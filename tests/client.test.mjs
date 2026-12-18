import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// Headless regression harness for the hand-written browser client.
// It executes client.js with a tiny hooks renderer and a fake v2 host.
const source = readFileSync(new URL("../client.js", import.meta.url), "utf8");
const sessionId = "sess-ui-test";
const requests = [];
const host = { mode: "standard", lastNonOff: "standard", sessionModes: {}, selfCheckState: "ok" };

function hostResponse(body) {
  if (typeof body.mode === "string") {
    host.mode = body.mode;
    if (body.mode !== "off") {
      host.lastNonOff = body.mode;
      host.sessionModes[body.sessionId] = { lastNonOff: host.lastNonOff };
    }
  }
  const selfCheck = host.mode === "off" ? null : { state: host.selfCheckState };
  return { ok: true, mode: host.mode, pending: null, lastNonOff: host.lastNonOff, sessionModes: host.sessionModes, selfCheck };
}

const hookState = [];
let cursor = 0;
let pendingRender = false;
const effects = [];
const react = {
  useState(initial) {
    const i = cursor++;
    if (!(i in hookState)) hookState[i] = typeof initial === "function" ? initial() : initial;
    return [hookState[i], (value) => {
      hookState[i] = typeof value === "function" ? value(hookState[i]) : value;
      pendingRender = true;
    }];
  },
  useRef(initial) {
    const i = cursor++;
    if (!(i in hookState)) hookState[i] = { current: initial };
    return hookState[i];
  },
  useEffect(fn, deps) {
    const i = cursor++;
    const previous = hookState[i];
    const changed = !previous || !deps || !previous.deps || deps.some((value, j) => value !== previous.deps[j]);
    if (changed) {
      hookState[i] = { deps };
      effects.push(fn);
    }
  },
  createElement(type, props, ...children) {
    return { type, props: props || {}, children: children.flat(Infinity) };
  }
};

let capturedComponent = null;
const documentMock = {
  getElementById() { return null; },
  createElement() { return { textContent: "", remove() {} }; },
  head: { appendChild() {} },
  addEventListener() {},
  removeEventListener() {}
};
const sandbox = {
  console,
  document: documentMock,
  fetch: async (url, options) => {
    const body = JSON.parse(options.body);
    requests.push({ url, body });
    return { ok: true, status: 200, text: async () => JSON.stringify(hostResponse(body)) };
  },
  window: { __ModuleLoader__: { load: null } }
};
// The factory returns its exports; capture the registered component through apply().
sandbox.window.__ModuleLoader__.load = function (definition) {
  const module = { exports: {} };
  const exportsValue = definition.factory((name) => { assert.equal(name, "react"); return react; });
  assert.equal(exportsValue.name, "dsh-custom-prompt-injection-v2");
  exportsValue.apply({ slots: { inject(name, fn) { assert.equal(name, "conversation.input.dock"); fn(); }, register(def, component) { capturedComponent = component; } } });
};
vm.runInNewContext(source, sandbox, { filename: "client.js" });
assert.equal(typeof capturedComponent, "function");

function render() {
  cursor = 0;
  const tree = capturedComponent({ sessionId, useProjection: () => ({ seq: 1, running: false, verdict: null }) });
  return tree;
}
function flushEffects() {
  while (effects.length) effects.shift()();
}
async function settle() {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
    await new Promise((resolve) => setImmediate(resolve));
  }
}
function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  visit(node);
  for (const child of node.children || []) walk(child, visit);
}
function text(node) {
  if (typeof node === "string") return node;
  if (!node || typeof node !== "object") return "";
  return (node.children || []).map(text).join("");
}
function badge(tree) {
  let found = null;
  walk(tree, (node) => { if (node.type === "button" && node.props["data-armor"] === "on") found = node; });
  return found;
}
function menuItems(tree) {
  const items = [];
  walk(tree, (node) => { if (node.type === "button" && node.props["data-mode-item"]) items.push(node); });
  return items;
}
function openMenu(props) { return props.onContextMenu({ preventDefault() {}, stopPropagation() {} }); }
function labels(items) { return items.map((item) => text(item).replace(/^[●○] /, "")); }

let tree = render();
flushEffects();
await settle();
assert.equal(pendingRender, true);
tree = render();
let button = badge(tree);
assert.equal(text(button), "标准模式（生效）");
assert.equal(button.props.style.borderColor, "rgba(59, 130, 246, 0.5)", "standard mode is blue");
assert.equal(button.props.style.minWidth, "140px");
assert.equal(button.props.style.justifyContent, "center");
assert.equal(button.props.style.color, "inherit");

// Right-click menu: green strong first, blue standard second, red off third; static labels only.
openMenu(button.props);
tree = render();
let items = menuItems(tree);
assert.deepEqual(items.map((item) => item.props["data-mode-item"]), ["strong", "standard", "off"]);
assert.deepEqual(labels(items), ["强力模式", "标准模式", "暂停注入"]);
assert.ok(labels(items).every((label) => !/生效|失效/.test(label)));

// Right-click switch to strong: button shows dynamic status, green palette.
items[0].props.onClick();
await settle();
tree = render();
button = badge(tree);
assert.equal(host.mode, "strong");
assert.equal(text(button), "强力模式（生效）");
assert.equal(button.props.style.borderColor, "rgba(16, 185, 129, 0.45)", "strong mode is green");
assert.equal(requests.at(-1).body.mode, "strong");

// Left-click must send explicit mode:off, not unsupported toggle:true. It must stay off.
button.props.onClick();
tree = render(); // in-flight optimistic render: no long pending suffix, fixed minimum width
button = badge(tree);
assert.equal(text(button), "暂停注入");
assert.equal(/状态已发生变化/.test(text(button)), false);
assert.equal(button.props["data-mode"], "off");
assert.equal(button.props.style.minWidth, "140px");
await settle();
tree = render();
button = badge(tree);
assert.equal(host.mode, "off");
assert.equal(requests.at(-1).body.mode, "off");
assert.equal("toggle" in requests.at(-1).body, false);
assert.equal(button.props["data-mode"], "off");
assert.equal(text(button), "暂停注入");
assert.equal(button.props.style.borderColor, "rgba(239, 68, 68, 0.5)");

// Left-click again returns to the last non-off mode (strong).
button.props.onClick();
await settle();
tree = render();
button = badge(tree);
assert.equal(host.mode, "strong");
assert.equal(requests.at(-1).body.mode, "strong");
assert.equal(text(button), "强力模式（生效）");

// A failed self-check changes only the dynamic button text/color, never the menu labels.
host.selfCheckState = "invalid";
openMenu(button.props);
tree = render();
items = menuItems(tree);
assert.deepEqual(labels(items), ["强力模式", "标准模式", "暂停注入"]);
items[1].props.onClick(); // choose standard
await settle();
tree = render();
button = badge(tree);
assert.equal(host.mode, "standard");
assert.equal(text(button), "标准模式（失效）");
assert.equal(button.props.style.color, "#f87171");
assert.equal(button.props.style.borderColor, "rgba(59, 130, 246, 0.5)");
openMenu(button.props);
tree = render();
assert.deepEqual(labels(menuItems(tree)), ["强力模式", "标准模式", "暂停注入"]);
assert.ok(labels(menuItems(tree)).every((label) => !/生效|失效/.test(label)));

console.log("client tests passed: menu order, static labels, dynamic status, colors, left-click on/off, no in-flight width jump");
