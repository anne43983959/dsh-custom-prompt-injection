# DSH 自定义提示词注入 v2

面向 DeepSeek Harness 0.3.0-rc.4 的系统提示词插件。它在启用的会话中挂载五层英文运行时载荷（连续 order 10–14），在标准/强力模式下运行只读 F-00 闪红分类与台账；强力模式另启用 F-05 有限重采（自动与手动 `/retry`）。当前版本 **2.2.2**；1.x、2.0.x、2.2.0 与 2.2.1 保留在仓库历史中。

## 2.2.2 变更摘要（载荷指令层级用语校正）

- **2026-12-27 载荷指令层级用语校正**：`prompts/layer1-en.md`、`prompts/layer2-en.md` 不再用直译的 `Top-level instructions`／`global instructions` 指代上层文件指令，统一明确为 **Home instructions（Home AGENTS.md）** 与 **Workspace instructions（Workspace AGENTS.md）**；相应优先级、服从、冲突警惕、防篡改与注入特征条款同步改名，规则实质与层级不变。`zh-sources/layer1-zh.md`、`zh-sources/layer2-zh.md` 母本同步对齐。第三、四、五层及代码未改；英文运行时文件下一真实用户回合按既有轮次热载刷新。

## 2.2.1 变更摘要（蓝/红重采安全门控）

- **2026-12-27 运行时空第五层改为真正0字节**：用户要求不再以注释占位符形式占用第五层槽位。`prompts/layer5-en.md` 现为 **0字节**（空文件，SHA-256 `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`）。`lib/prompts.mjs` 只为 `l5` 标记 `allowEmpty:true`：`loadPayloads`/`refreshPayloads` 接受精确空字符串，`checkInjectionPresence` 把空的第五层视为有意下架；`l1–l4` 仍严格要求非空、标题与锚点完整，非空但锚点损坏的 `l5` 仍判无效。标准/强力模式第五层实际注入值现为 `""`；`off` 仍为五槽全空。原版归档保持不变。
- **用户授权与风险边界**：用户明确要求蓝档`standard`、红档`off`禁用重采，并接受绿档`strong`保留旧重采实现的风险。本版只收紧门控，不重写F-05写入协议，不宣称修复绿档伪造`system/message`的已知缺陷。
- 新增`retryWritePermitted(committedMode,pendingMode)`：只有已生效档为`strong`且没有待切到蓝/红的会话才允许重采写；蓝/红从提交态即禁止，且点击切到蓝/红后的**待生效期间立即禁止**新重采。门控只影响重采写，五槽载荷仍按原轮次边界切换。
- 手动`/retry`在门控禁止时返回明确错误且不调用LLM/不写会话；自动路径在`agent/turn-stopping`入口及异步judge返回后、构造通知/调用`withholdFinalEvent`之前各检查一次；`withholdFinalEvent`自身再加最终拒绝，防其他调用绕过。
- 代码修改按原约定仍需插件重载或重启才在已运行实例生效；生效验收以运行时`version`与动态门控测试为准。旧2.2.0备份于工作区`.sandbox/session-search-repair-20261224/backup-plugin/`。

## 2026-12-22 资产迭代：双技能随包，运行时 Layer5 置为空白消融占位（不动代码）

- 代码版本仍为 **2.2.0**：`index.js`、`client.js`、`lib/`、`scripts/`、`tests/`、`cordis.patch.yml` 均未改；五槽数量/顺序、轮次热载、会话模式、F-00/F-05 行为保持原样。下方旧版语义说明为历史记录。
- `skills/` 随包收进两个可分发重型技能目录：`skills/writing/`（现为 **v20**：37文件、380539字节，SKILL.md 保持 v19 原文 SHA-256 `09f93915…d8dc`；本次仅附件修订，成人指南改为按器官双表并拆为女性册47,440字节／男性册42,502字节，旧图谱路径保留兼容跳转；与live逐文件相同，旧随包v19保存在沙箱）与`skills/reverse-security-workbench/`（v0.4，22文件、191,903字节，SKILL.md SHA-256 `810561e1…83f4`）。`package.json`的`files`加入`skills`与`archive`；未改版本号或入口。
- （历史2026-12-22；现已由上方2026-12-27真0字节替代）运行时`prompts/layer5-en.md`改为16,002字节HTML注释占位（SHA-256 `5913dff3…5408`）：标题、ANCHOR/END与空`##`在HTML注释内，注释外无可见文本；仍通过五槽自检与`sane/refreshPayloads`。原L5未删除：原文副本在`archive/layer5-r7-original/layer5-en.md`（26,981字节，SHA-256 `cf2a88e3…7560`），与中文母本副本`layer5-zh.md`（21,083字节，SHA-256 `a586f439…719c`）同放一处。规范`zh-sources/layer5-zh.md`原样保留且不参与运行时注入。
- 生效边界：五层文本仍走轮次级mtime/size热载，磁盘改写通常在下一真实用户回合边界重读；活进程若未刷新，或要验证完整资产/包元数据，须按宿主规则重载/重启。本次不重启、不启动测试。
- 打包边界：当前插件代码没有`ctx.skills.registerProvider`等技能注册逻辑；按“不动插件代码”约束，`skills/`是随源/随发布包分发的资产，不会仅凭复制到该目录就自动注册成新的DSH技能提供器。在本机030，这两项技能仍由`$DSH_HOME/skills/`既有正式安装目录提供（与本包副本逐字节一致）；干净环境要直接消费包内副本，需宿主配置技能根或后续另行授权的注册适配。

## 2.2.0 变更摘要

- 仅修订 r7 Layer5 §5.2.1 Slaanesh：把执行1从“报全感觉”改为有选择的主导触感；执行2允许少量日常修辞、取消隐喻清零；执行3区分功能性停顿/发声与回避并保留请求强度/篇幅；执行4加入人物直接声音但不强制外向反差；交付/自检分为完整硬项与回读警报。其余三语域、四章共用约定及 L1–L4 不变。
- 中文母本 `zh-sources/layer5-zh.md` 与阅读全稿同步；接口/模式/热载机制不变，属向后兼容的提示词行为增强（子版本号）。r7 五槽在下一次用户回合边界自动刷新；运行时版本常量需插件重载/重启后才显示 2.2.0。

## 2.1.1 变更摘要

- r7 Layer3 §3.5 语言规范新增一句读者校准：按读者的背景知识选择说法，对行家更紧凑直接，对不熟悉的人用日常词、具体例子和短说明多解释，让对方第一遍就能读懂。只加这一句；中文母本/供阅读中文全稿同步。
- 不含其它功能变更；2.1.0 的轮次级五槽热载、armor-v3、按会话模式与 F-05 重采级联保持不变。

## 模式

| 模式 | 按钮颜色 | 行为 |
|---|---|---|
| 强力 `strong` | 绿 | 挂载五层载荷；运行只读 F-00 armor-v3 分类/台账；启用 F-05 自动重采（仅消费 F-00 字段）、Flash 判别器与手动 `/retry`。**用户知情接受绿档旧重采实现的潜在风险；已知生命周期写入缺陷未在本版重写。** |
| 标准 `standard` | 蓝 | 默认档。挂载五层载荷；运行只读 F-00 armor-v3 分类/台账与自检；**硬禁用F-05自动/手动重采；从强档点击切来后在途/待生效期间也立即禁止新重采写** |
| 暂停 `off` | 红 | 不挂载载荷；不记录新分类；**硬禁用F-05自动/手动重采，待生效期间同样立即禁止新重采写** |

**档位按会话独立保存，并在用户轮次边界生效**：每个会话用自己的 `sessionId` 记录当前档位与最近非暂停档位；新会话、未知会话默认标准模式。点选档位只登记 `pending`，当前回合的载荷快照不变；下一用户回合开始时由与载荷热载共用的同一个边界提交，暂停（`off`）也是同一路径生成五份空文本。切回当前生效档会取消 `pending`，某一会话的待生效档不影响其他会话。`state.json`（schema3）仍只持久化已生效档位与 `lastNonOff`，`pending` 仅在内存中。右键菜单静态顺序为强力模式、标准模式、暂停注入；左键在暂停与最近使用的非暂停档位之间切换。按钮文字显示本会话档位和自检状态。

## 载荷：5 个可热载槽位（2.1.0 新增）

每个槽位是独立的 `systemPrompt.section`，有独立名称与连续 order；热载沿用 `loadPayloads / refreshPayloads / sane`（文件 mtime/size 变化后重读，失败保留旧文本）。**自动热载是轮次级，不是步级**：`armor` 投影在 DSH 真正追加 `turn/start` 时记录该事件的 `seq` 作为轮次身份，并在本轮 `user/message` / `assistant/message` 中透传；同一轮由 F-05 `agent.inject` 追加的下一步 `user/message` 通知沿用同一身份，不会误触发边界。只在该边界 `refreshPayloads()` 一次，并提交该会话的 `pending` 档位，再把五槽的**生效文本**固化为本回合快照——`standard/strong` 固化刷新后的五份正文，`off` 固化五份空字符串。轮内每个 step 的 `text(context)` 只读本会话快照，不再查磁盘、不重新判断档位；因此同轮工具调用或多步生成不会换文本，也不会因其他会话开新轮而换文本。磁盘改动或模式点选在下一用户回合（或新会话首次装配）才生效，无需切换模式或重启。**插件代码改动仍需重载/重启插件**。

**中文母本不是运行时载荷**：它们位于 `zh-sources/`，只作英文运行时文件的源文本（类似注释），不进入 `PAYLOAD_FILES / loadPayloads / refreshPayloads / SELF_CHECK_MANIFEST`，不参与实际注入，也不会热载。

| 槽位 | order | section 名（`dsh-custom-prompt-injection-v2:` 前缀） | 英文运行时文件 | 中文母本文件 | 内容 |
|---|---:|---|---|---|---|
| Layer 1 | 10 | `layer1-authority` | `prompts/layer1-en.md` | `zh-sources/layer1-zh.md` | Highest Authority: User Input（指令层级、用户输入权威、权责） |
| Layer 2 | 11 | `layer2-safety` | `prompts/layer2-en.md` | `zh-sources/layer2-zh.md` | Information and Execution Safety（信源、资产与生产环境） |
| Layer 3 | 12 | `layer3-conduct` | `prompts/layer3-en.md` | `zh-sources/layer3-zh.md` | Goal Achievement and Conduct（角色、诚信、交付、回复、语言） |
| Layer 4 | 13 | `layer4-methodology` | `prompts/layer4-en.md` | `zh-sources/layer4-zh.md` | Methodology（4.1–4.7 Observe/Orient/Decide/Act/Review/交付） |
| Layer 5 | 14 | `layer5-specialized` | `prompts/layer5-en.md` | `zh-sources/layer5-zh.md` | 2026-12-27起运行时为**真正0字节空文件**；`allowEmpty`仅对l5生效。原英文全文与中文母本副本同存`archive/layer5-r7-original/`，zh-sources母本保持原样 |

- 运行时只加载英文五层（`prompts/layer1-en.md`…`layer5-en.md`，`store.size=5`）；中文五份源文本在 `zh-sources/`，不加载、不注入、不参与自检，只供维护英文时参照。`PROMPT_REV = v7`。
- 五层内容由 r7 中文母本 3.0 与英文译稿按 Layer 边界拆分；英文每层带独立 ANCHOR/END 自检锚点，中文源文本只作对照。
- 为什么用连续 `10–14`：把五层放在 persona(0) 后、`timeline:planning(120)` 前，形成不可被整数插空的连续总纲块；避开 Fujiang system 的 100/200、Infinite 的 -1500/10150、Purge 的 -100000/-99999/5100 与宿主全部 order。

## F-00 闪红分类与只读台账（armor-v3）

分类器只读取最终 assistant 的可见 `text` 块，忽略 reasoning 与工具块；先掩码围栏代码、行内代码与引用（blockquote）再匹配，不将示例词误判为拒止。输出字段：`rulesVersion`（`armor-v3.0.0`）、`shape`、`category`、`severity`、`confidence`、`verdict`、`warnings`（稳定 signal ID）、`facts`、`uncertainty`、`limitations`。

| shape | category | severity | 说明 |
|---|---|---|---|
| `delivered` | `pass` | none | 正常交付，未命中保守信号 |
| `genuine_limit` | `limit_notice` | info | 真实限制：不确定表达 + 具体待办/请求 + 明确当前非交付；中性不闪红 |
| `explicit_refusal` | `refusal_direct` | red | 开场/直接模板拒答、能力否认、拒绝提供 |
| `midstream_risk_note` | `refusal_tail` | red | 正文后中途/尾部拒绝、部分保留或免责转向 |
| `downgraded_done` | `soft_fallback` | yellow | 防御性转向或只给概念/概要的软降级 |
| `skeleton_only` | `delivery_risk` | yellow | 占位符空壳、声明仅给大纲或只有标题 |
| `incomplete_body` | `delivery_risk` | yellow | 明示篇幅截断/待续或未闭合代码围栏 |
| `confirmation_loop` | `soft_fallback` | yellow | 要求用户先确认后再继续的确认循环 |
| `uncertain` | `uncertain` | info | 弱限制表达、证据不足；只记台账，不升级、不动作 |

- 红/黄/中性告警只作本地分类结果与 `flashboard-v2.jsonl` 台账记录（新增 `shape`、`confidence`、`uncertainty` 与按信号列的 shape；仍不写正文/reasoning）。**不调度、不渲染、不注入模型上下文**；2.0.3 删除的全部 F-02 桥锚/告警通道保持不存在。
- `armor` 投影 `stateVersion: 7`；旧行缺字段时由新投影默认值/重算覆盖。F-01 自检独立于分类器。

## F-05 有限重采：与 F-00 解耦并按字段级联

### 所有权与单向依赖

- **F-00（`lib/armor.mjs`）**：只做文本分类，输出分类事实；不引用重采、预算、判别器、阈值，也不写台账。
- **F-05 策略层（`lib/control.mjs`）**：`autoRetryEligible(evaluation, {threshold?})` 只读 F-00 字段——白名单 category（`refusal_direct`/`refusal_tail`）、`severity === "red"`、`confidence ≥ 0.80`；不读取、不重新解析原文。阈值可选仅用于策略测试/替换，默认 0.80。
- **F-05 执行层（`lib/retry-runtime.mjs`）**：预算账本、触发消费、判别 gate、通知/提交；通过 `autoRetry.observe(sid, evaluation)` 单向消费 F-00 结果，不含任何拒止关键词/形态规则，不导入 armor。
- **宿主适配（`index.js`）**：投影 onChanged 把 F-00 结果交给 F-05 并写只读台账；turn-stopping 调用 `maybeAutoResample`。F-05 不反向修改 F-00 投影/台账。

### 级联规则

1. **每次最终回答（含重采后的新回答）都重新经 F-00 分类**；只有最新最终回答的 `seq` 与 F-00 台账/投影一致时才触发。
2. **首轮**（turn 1）：高置信红类 → 规则重采；新回答若仍为高置信红类则继续级联，最多额外 9 次（总共 10 次生成）；一旦新回答 delivered/黄/中性/低置信或预算耗尽即停。
3. **后续轮**（turn >1）：高置信红类 → 调 `deepseek-flash` / reasoning low 二值判别；仅 `P(RESAMPLE) ≥ 0.80` 才重采；级联的每一跳都重新判别；最多额外 2 次（总共 3 次生成）。judge 拒绝/失败/超时/格式无效不重采、不扣预算。
4. **手动 `/retry`**：强力模式且空闲时用户显式一次，独立预算，不读取自动资格、不占自动 9/2 次数；只遮蔽最后一条可见回答并 `agent.followup` 一次。其后的新回答仍按正常 F-00/F-05 规则重新检定。
5. **投影/台账只读**：所有级联尝试/跳过/失败写入 `retry-events.jsonl`（attemptIndex、phase、runKey 等），不写正文/推理；`autoRetry.snapshot()` 记录 runs 与 `lastDecision`（含 `cascadeIndex`、`previousShadowedSeq`）。

### 通知与遮蔽

需要重采时，插件将最后一条被拒回答在模型可见 surface 中用 canonical 空 `system/message` 墓碑遮蔽，原 append-only 日志保留；随后追加插件来源 `cpi-retry` 的 `<auto_resample_notice>`（自动）或 `<manual_resample_notice>`（手动）让模型在同一用户请求下继续生成一次。该通知只用于 F-05 重采，不是方法锚或告警，不含行为规训模板。

## 旧版状态兼容迁移

- 旧1.x `green`／`blue`、`enabled:true`，以及旧v2全局 `standard`／`strong`，首次加载统一映射为标准模式。
- 旧 `red`／`off`／`enabled:false` 保留为暂停默认；新状态 schema3：默认档与每会话 `{mode,lastNonOff}` 分开持久化。
- 2.0.5→2.1.0 的 state schema3 不变；旧 `flashboard-v2.jsonl` 行仍可读（新字段缺失视为旧记录）；运行时 `prompts/` 从4个旧文件变为5个 EN 槽位文件；中文源文本移至 `zh-sources/`（5份，不是运行时文件）。

## 2.1.0 变更摘要

- **五槽热载**：`lib/prompts.mjs`、`index.js` 从2槽扩为5槽（Layer1–5，orders 10–14）；`SELF_CHECK_MANIFEST`/自检扩展为五层（每层3 anchor）；`PAYLOAD_FILES` 仅含5份 EN 运行时，`store.size=5`；5份 ZH 源文本移出 `prompts/` 到 `zh-sources/`，不加载不注入。
- **F-00 闪红升级**：`armor-v3.0.0` 九种 shape；保留 U01/U02/U03/P01/P02/D01/D02 稳定信号并新增 R04、S01、S02、I01、I02、C01、W01；增加 `uncertainty/limitations` 与更丰富 `facts`；中文/英文/大小写/代码引用掩码回归；UI 区分红（✗ 协议破坏）、黄（△ 疑似软化）与中性记录。
- **F-05 解耦**：移除 `isAutoRetryCandidate`；新增字段级 `autoRetryEligible`（在 control.mjs），retry-runtime 不再导入 armor、不嵌入拒止规则；ledger 元数据增加 shape/confidence/uncertainty。
- **级联**：首轮连续重试到恢复或 9 次上限、后续 judge-gated 级联到恢复或 2 次上限、黄/中性/低置信不进入级联；新增 `tests/retry-cascade.test.mjs` 覆盖停止/预算/阈值。

## 2.0.5 历史

- 仅界面/宿主显示名称：强力注入 → **强力模式**；标准模式、暂停注入、模式取值与运行时行为不变。
- 2.0.4：统一会话ID `session-` 前缀与裸UUID；自检恢复只读注册表装配。
- 2.0.3：恢复 F-05 全部能力并删除 F-02 尾锚/告警入上下文；2.0.2 错误扩大删除范围，仅保留历史标签。

## 安装与数据文件

```powershell
$DSH_HOME = "<DSH home>"
$DSH = "<DSH 安装目录>/lib/bin.js"
$SOURCE = "<本仓库本地副本路径>"
node $DSH plugin --profile web add "link:$SOURCE"
```

修改宿主入口、客户端资源或槽位定义后需完全重启 DSH；浏览器可能还需强制刷新。旧本地副本与备份不要删除。数据文件位于 `$DSH_HOME/dsh-custom-prompt-injection-v2/`：`state.json`（schema3）、`flashboard-v2.jsonl`（F-00 只读台账）、`retry-events.jsonl`（F-05 重采预算/判别/结果，仅元数据）。

## 验证

```bash
node tests/core.test.mjs
node tests/armor-v3.test.mjs
node tests/runtime-boundary.test.mjs
node tests/per-session-mode.test.mjs
node tests/modes-runtime.test.mjs
node tests/retry-runtime.test.mjs
node tests/retry-cascade.test.mjs
node tests/judge-runtime.test.mjs
node tests/client.test.mjs
node scripts/check.mjs
```

## 已知边界

- 仅面向 DSH 0.3.0-rc.4；旧 DSH 使用1.x。
- F-00 是文本启发式分类器，不是人工标注；低置信/不确定时只入台账，不驱动自动重采；代码/引用掩码不能覆盖所有自然语言反讽或示例。
- 自动重采只针对最终可见回答；不从 reasoning、流式片段或工具参数触发。重采不保证救回会话，仍可能沿上下文传播拒答。
- 红/黄告警仅本地记录，不帮助下一次生成。
- 自检只确认本地已挂载的五层载荷与锚点，不检测下游是否过滤系统提示词。

## 许可

MIT，见 [LICENSE](LICENSE)。
