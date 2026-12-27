import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { retryWritePermitted, version } from "../index.js";

test("F-05 retry writes are hard-off in blue/standard and red/off for committed and pending targets", () => {
  assert.equal(version, "2.2.1");
  // Green/strong is the only enabled path; the user explicitly accepts its risk.
  assert.equal(retryWritePermitted("strong"), true);
  assert.equal(retryWritePermitted("strong", null), true);
  assert.equal(retryWritePermitted("strong", "strong"), true);
  // Blue/standard and red/off never retry.
  assert.equal(retryWritePermitted("standard"), false);
  assert.equal(retryWritePermitted("off"), false);
  assert.equal(retryWritePermitted("standard", null), false);
  assert.equal(retryWritePermitted("off", null), false);
  // A pending switch to blue/red disables retry immediately for the rest of a strong turn.
  assert.equal(retryWritePermitted("strong", "standard"), false);
  assert.equal(retryWritePermitted("strong", "off"), false);
  assert.equal(retryWritePermitted("standard", "strong"), false, "pending green is not active until its turn boundary");
  assert.equal(retryWritePermitted("off", "strong"), false);
  assert.equal(retryWritePermitted("strong", "unknown"), false);
  assert.equal(retryWritePermitted(undefined, undefined), false);
});

test("only green/strong may reach a retry write, and pending mode is rechecked after async judge", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const src = readFileSync(join(root, "index.js"), "utf8");
  assert.ok(src.includes("retryWriteAllowedFor\(sid\)") || src.includes("retryWriteAllowedFor(sid)"));
  assert.equal((src.match(/function retryWriteAllowedFor\(sid\)/g) || []).length, 1);
  assert.equal((src.match(/withholdFinalEvent\(/g) || []).length, 3, "one definition plus two gated callers");
  assert.ok(src.includes('if (!retryWriteAllowedFor(sid)) return false;'));
  assert.ok(src.includes('if (!agent || !retryWriteAllowedFor(agent.id)) throw new Error("retry-write-disabled-by-mode");'));
  const guard = src.indexOf("// A judge await may yield while the UI switches to blue/red");
  const notice = src.indexOf("const notice = buildAutoRetryMessage", guard);
  const write = src.indexOf("withholdFinalEvent(agent, original", notice);
  assert.ok(guard > 0 && notice > guard && write > notice, "post-judge mode recheck must precede notice construction and the only auto-retry write");
});
