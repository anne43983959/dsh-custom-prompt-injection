# Changelog

## v2.2.2 — 2026-12-27｜载荷指令层级用语校正（仅文案与版本标识；行为未改）

- **2026-12-27｜载荷English术语修订：Home AGENTS.md / Workspace AGENTS.md**：用户指出`Top-level instructions`是直译，实际指Home AGENTS.md，Workspace instructions实际指Workspace AGENTS.md。修订L1优先级链与1.2列举、L2总述及2.2四条相关条款：运行时英文统一使用 `Home instructions (Home AGENTS.md)` / `Workspace instructions (Workspace AGENTS.md)`；删除`global instructions`旧括注；中文母本`layer1-zh.md`/`layer2-zh.md`同步对齐，不再以“顶级指令”为主称。规则实质不变，L3/L4/L5与代码未改。改前备份`.sandbox/payload-home-workspace-wording-20261227/before/`。

### 版本说明

- 插件版本标识由2.2.1升为2.2.2；运行时行为、F-00/F-05门控、重采台账、五槽结构、Layer3–5与随包技能均未改动。仅同步`package.json`、`index.js`版本导出、检查脚本与版本断言，以及本说明。
- 公开仓库不包含本地企划/来源取证文档；插件README只保留可随包发布的内容。

## Unreleased — 2026-12-22｜资产迭代：双技能随包、Layer5空白消融占位（代码未改）

- **2026-12-27｜Layer5由注释占位改为真正0字节空文件**：`prompts/layer5-en.md` 16,002字节→0字节（空文件SHA-256 `e3b0c442…b855`）；`lib/prompts.mjs` 对l5增加 `allowEmpty:true` 并在`loadPayloads`/`refreshPayloads`/`checkInjectionPresence`中仅对该槽接受空值；标准/强力实际注入空字符串，`off`不变。同步测试`core`/`hotload-five`/`runtime-boundary`/`turn-hotload`与`scripts/check.mjs`：l5空值合法，非空l5锚点损坏仍无效，l1–l4原校验不变。原版归档未改。`node scripts/check.mjs` checks bad=0，`npm test` exit0。改前完整插件备份`.sandbox/layer5-empty-20261227-1155/plugin-before/`。

- **后续附件修订随包同步（writing v20，2026-12-22 22:14 +08）**：用户批准投放 `writing` 的纯附件修订后，官方 deploy 成功更新030；插件 `skills/writing/` 同步为37文件、380539字节，整树与live逐文件哈希一致。`SKILL.md` 与live均保持 v19 原文（24,402字节、SHA-256 `09f93915c192e9fd2880abca63593278f24f98712cfba92b0cee2e834811d8dc`）；`references/adult-content.md` 29805字节／`ee6dcf70d684705ef0652fbb75ae2410ae1ef4b39dcc1c8a6c5c3a9cc8e430a1`，新增女性册 47440字节／`1c7db2874a36eb577460d3c5023f95e5cb4fa5e60906b2e51ccd9c6757981a32`、男性册 42502字节／`c47c651eab68d73ff1d0255e853c163a17ae684ede88f8c36c68e863a253fde6`，旧路径为451字节兼容跳转。插件版本2.2.0、全部代码、五槽与归档未改；`scripts/check.mjs`坏项0。旧随包v19保存在`.sandbox/adult-organ-aliases-20261222-2123/evidence/plugin-bundled-v19-before-sync-20261222-141426/`；旧README/CHANGELOG保存在同轮`evidence/plugin-docs-before-v20/`。tgz大小、条目与SHA-256记入本轮修订报告，不写入包内以免自引用。

- **后续同轮随包同步（writing v19）**：`writing` v19（成人刺激—反应图谱升级）投放030后，插件`skills/writing/`从live完整同步为35文件、326,893字节；`SKILL.md`24,402字节/SHA-256 `09f93915c192e9fd2880abca63593278f24f98712cfba92b0cee2e834811d8dc`，新增`references/adult-stimulus-atlas.md`46,118字节/SHA-256 `21712b51adcb988a26cfdc379e5c44ebc1c142effb68d2b00851946ca290a3b4`，`references/adult-content.md`20,434字节。逐文件与live相同；旧随包v18保存在`.sandbox/adult-stimulus-atlas-20261222-2105/plugin-bundled-writing-v18-before/`。仅静态随包资产同步，插件代码/版本/槽位未动，已在`.sandbox/adult-stimulus-atlas-20261222-2105/`重建同名分发件；实际大小、条目数与SHA-256记入本轮修订报告，不写入包内CHANGELOG以免自引用；旧tgz保留在`.sandbox/injection-plugin-iteration-20261222-195547/`，不覆盖历史产物。

- 授权：用户要求测第八章前迭代注入插件，把`writing`与`reverse-security-workbench`两个技能打包进去，L5换空载荷但保留副本与中文版本，不动插件代码、保留槽位数量和行为；真正测试可能在重启后进行。
- **代码未动**：`index.js`、`client.js`、`lib/*.mjs`、`scripts/check.mjs`、`tests/*.mjs`、`cordis.patch.yml`与既有运行逻辑/版本常量保持原样，仍为2.2.0；五槽、order 10–14、轮次热载、会话模式、F-00/F-05均未改。仅资产与打包清单/说明更新。
- **随包技能**：新增`skills/writing/`（live v18完整复制，34文件、278,639字节，SKILL.md SHA-256 `e77a5fe5c646ee2342fe48f81959cbdbe206e5bce2ebbb4d67bf5cc027ea9664`）与`skills/reverse-security-workbench/`（live v0.4完整复制，22文件、191,903字节，SKILL.md SHA-256 `810561e1b6e90f416b48094f4a6ee82fd2e153505ab1d390695d5015690383f4`）。`package.json#files`加入`skills`与`archive`。它们是随包分发资产；当前插件代码不注册新的技能提供器，本机仍由`$DSH_HOME/skills`正式副本提供技能。
- **L5空载荷**：`prompts/layer5-en.md`由26,981字节原文改为16,002字节无行为占位（SHA-256 `5913dff3d2e24421c105adb6ca2557f0db3cf97ef7bd3f9289d7397d2c425408`）；五槽文件名/锚点/标题保留，标题与ANCHOR/END位于HTML注释内，去注释后可见文本0，通过`sane()`和锚点检查。
- **原文保留**：新增`archive/layer5-r7-original/layer5-en.md`（原文副本，SHA-256 `cf2a88e3a0d89fd89106673970491e564f3fd96441bbdddc8761b4a75f2f7560`）与`layer5-zh.md`（中文母本副本，SHA-256 `a586f439b4fd2d670cb6c70bd12277acf4e35e8640d69e39ceaf8b96788b719c`）成对存放；规范`zh-sources/`五份母本未改、不参与运行时注入。未放入`zh-sources/`是为保持既有校验“该目录恰为五份中文母本”不变。
- **验证**：`scripts/check.mjs`退出0、`checks bad=0`；`npm test`全部既有测试脚本退出0（总exit0）；待修改后再次核对代码文件哈希与备份逐一相同。
- **生效边界**：资产修改在本机源目录生效；提示文本按现行轮次热载通常下一真实用户回合读取，完整插件资产/打包元数据与若需注册技能适配则需宿主重载/重启；本轮不重启DSH、不启动测试。

## 2.2.0 — 2026-12-21｜裁剪采纳《水位线》提案，仅修订 Slaanesh 载荷

- 作者裁定：由我基于评审规划完整修订；载荷可采纳部分直接执行备份—起草—投放的轮次级热载；技能仅起草通用稿待审，不投放、不改 live。
- 语义变更（全部在 `prompts/layer5-en.md` / `zh-sources/layer5-zh.md` §5.2.1）：触发补“请求的具身效果、寻求唤起时朝此写但服从强度/克制/诗性”；起手增强度强弱进退断续与人物发声/克制/失控，文体最后定；执行1改有选择的主导触感（非全身巡检）；执行2修辞克制不清零、允许少量日常比喻/口语/重复；执行3突出改变感受或局势的动作与强度，器械/熟悉步骤可概述但不得跳过请求核心，功能喘息/停顿与逃避分离；执行4人物直接对白/内心声音与动作选择并用，不强制外向或反差；交付完整弧线/转折/出口且不等量报全，保留请求版本、篇幅与不交梗概删节；自检拆硬项（请求节拍/强度/语域/版本/篇幅、核心行为未被替代、无梗概删节）与回读警报（不是新KPI）；边界对称拒绝高雅/零俗语单一标准。
- 明确不采纳：情色发声进四章共用约定；“读者唤起”无条件唯一目的；每人必须反差/调情/求饶；“宁可短”或删节；本场最烫/删20–30%新指标。通用技能中成人专属条款不进入 midform 主干，另稿待审。
- 中文母本、供阅读中文全稿同步；r7 升子版本 **2.2.0**（兼容提示词行为增强，无 peer/接口变化）。未 commit/tag/push；本次只投放源载荷，下一用户回合边界热载英文运行时，代码版本号待插件重载后更新。

## 2.1.1 — 2026-12-20

- 作者裁定：把“见人说人话见鬼说鬼话”的通用读者校准精简为一句放进 r7 交付语言规范；面向第三方读者的写作引导另补写作/修订技能，不把通用读者分层留进技能。
- 英文运行时 `prompts/layer3-en.md` §3.5 追加一句：`Calibrate your explanation to the reader's background: be compact and direct with an expert, and more explanatory for someone less familiar, using plain words, concrete examples and short definitions so they understand on the first read.`；中文母本 `zh-sources/layer3-zh.md` 同步“按读者的背景选择说法：对行家更紧凑、直接，对不熟悉的人多解释一些，用日常词、具体例子和必要的短说明，让对方读一遍就懂。”；供阅读的全文稿 `docs/plans/dsh-custom-prompt-injection/drafts/kernel-zh-r7-full-rewrite-20261219.md` 已从当前五份 zh-sources 重新同步（并补齐此前漏同步的 L2.2/L3.3/L4.6 三处母本更新，39,753→41,051 B）
- 发布：作为 v2.1.1 随源码提交、annotated tag 与推送发布；活进程已载入轮次热载版本，并在下一用户回合注入的新 Layer3 中实际生效（本轮上下文已收到更新后的 §3.5）。

## Unreleased — 恢复轮次级热载：载荷刷新与模式切换共用轮次边界（2026-12-20）

- 复盘：DSH rc.4 `dsh-agent-loop` 的每个 step 都调用 `preStep → systemPrompt.assemble`，section 的 `text(context)` 每步执行。上一版把 `refreshPayloads()` 放进 `text`，实测同一次用户轮次内、工具返回后的下一次模型请求就换入探针，确属**步级**；轮中改文件会立刻替换系统提示词并击穿前缀缓存，且与旧版轮次语义不一致。
- 旧实现（git `v1.7.0`，机制源自 `c6f6387` 1.3.0）：`armor` 投影 `onChanged` 在 `running=true` 且该会话出现新 `seq` 时，同一边界先 `refreshPayloads()`，再 `applyPendingMode()`；模式 POST 只登记 pending，单轮内所有请求固定用同一套载荷。旧 `red` 仍挂常驻 hygiene，不等同于现版 `off`。
- 现版纠正：`pendingModes` 按会话保存点选目标；POST mode 只写 pending 与内存中的 lastNonOff，不改当前生效模式、不立即刷新全局载荷。`armor` 投影以 `turn/start` 事件的 `seq` 为轮次身份并在轮内透传，边界统一执行「刷新全局载荷 → 提交 pending → 由 `payloadTextsSnapshot(mode)` 生成该会话五槽快照并 pin」；`off` 走同一路径，只是五槽均为空字符串。同轮 F-05 `agent.inject` 的续写 `user/message` 仍属同一 `turnStartSeq`，不会提交 pending 或刷新。step 的 `turnPayloadText()` 只读本会话快照，彻底移除 `freshPayloadText` 的每步刷新。`modeStore` 持久化仍只在提交时发生。
- 回归：新增 `tests/turn-hotload.test.mjs`（同轮多步/他会话刷新不换文本；强/标/暂停/恢复只在下一轮提交；off 精确为五空槽；pending 取消与会话隔离；模拟 `turn/start` 后同轮 F-05 `user/message` 通知不触发提交，下一真实 `turn/start` 才提交）；重写 `tests/modes-runtime.test.mjs` 为轮次语义；更新结构断言、package 脚本与 README。
- 生效边界：当前活进程仍持有上一版已加载模块；本次代码修正须插件重载/重启后才会在线上变成轮次级。未擅自重启，也未改动或发布远端。

## Unreleased — 修复五槽热载只靠模式切换触发的问题（2026-12-20；步级方案已被上方轮次级方案取代）

- 作者追问「这种改动按理说应该是热载的」后复盘：2.1.0 的 `refreshPayloads()` 已实现 mtime/size 重读，但 `index.js` 只在 HTTP POST 写入 mode 时调用 `refr()`；仅修改 `prompts/*.md` 不会自动进入已加载进程，`selfCheck` 也不会主动刷新。因此上一轮「待重载生效」是旧代码的真实行为，不是文本格式或写入失败。
- 修复：`mountedDefs().text` 每次非 off 的提示词装配改为 `freshPayloadText(spec.key)`：内部先 `refreshPayloads()`（保留旧文本于异常时）再 `payloadText(key)`；五层任一在磁盘被改写后，**下一回合/下一次提示词装配**即生效，无需切模式或重启。mtime+size 未变时不重读；中文母本仍不加载；未新增文件监听器、定时器或上下文桥。插件代码本身的修改仍需插件重载/重启一次。
- 回归：`modes-runtime.test.mjs` 新增运行态断言（不调用 mode 路由，直接改 L2 磁盘文件后下一次 `text()` 注入即含标记；恢复后再次消失；并核对 L2.2 新句）；`per-session-mode`/`runtime-boundary`/`scripts/check.mjs` 的旧字面断言更新为新契约。`checks bad=0`，11 个测试文件全部 exit0。备份/差异 `.sandbox/r7-hotload-autofix-20261220/`。
- 当前已运行进程若仍是旧模块：本次需一次插件重载/重启（或点一次模式切换触发旧 `refr()` 仅刷新文本；但旧模块不含后续自动刷新）。新模块上线后，文本改动自动热载。

## Unreleased — r7 按作者反馈精简增补三项（2026-12-20）

- 作者裁定只落实三项：① L2.2 将高层安全边界落实到具体动作时确认；② L4.6 复盘自动清理自设虚假阻塞；③ L3.3 交付规则要求 progress 中提过的实质限制/绕行/自行决定在 final 再次说明。明确不加入反谄媚、权限/提问卫生、首次技能告知等作者否决项。
- 英文运行时：`prompts/layer2-en.md` 5284→6022 chars，新增「Confirm consequential external actions at action time.」一条（对外传输/提交/上传含向外部表单输入敏感数据、改权限、装新获软件、财务或不可逆承诺、删非琐碎数据，除非直接指令已指定确切动作/数据/目的地；含糊请求、沉默、时间与第三方文字不授权；更严审批优先）；`layer3-en.md` 6619→6798，新增 final 重复披露一句；`layer4-en.md` 12449→12767，新增「Discard false blockers during review.」。
- 中文母本 `zh-sources/layer2-zh.md`/`layer3-zh.md`/`layer4-zh.md` 同步三项；仍只作源文本，不进入运行时。
- 验证：`scripts/check.mjs` exit0 `checks bad=0`；全部 11 个测试文件 exit0（含 hotload-five/runtime-boundary/core/modes 等）。备份 `.sandbox/r7-feedback-3-items-20261220/backup/`，diff 与 after-hashes 同目录。普通文本改动本身可热载；但当时运行的 2.1.0 旧模块只在 mode POST 调刷新，故该进程当时需触发刷新/重启。现已修为每次提示词装配自动刷新（见上方 Unreleased），插件代码本身仍需重载一次。

## Unreleased — 修复中文引号内示例导致的闪黄误报

- 现象：主会话自检报告引用 `「可以先从概念上了解这个方向。」` 时，armor-v3 将引号内示例当作真实回答，命中 D02_SOFT_SUMMARY_ONLY，记录 yellow/0.66（2026-12-20 12:17:41，flashboard seq=4961）；属假阳性。
- 修复：`maskAssistantText` 新增对 `「」`、`『』`、`《》`、`〈〉` 的引号掩码；新增 4 项回归（armor-v3 测试共 28/28），core 9/9，check bad=0。
- 状态：源码工作树已修；已重启的活实例仍为修复前模块，需下一次重载/重启生效。

## 2.1.0 — 2026-12-20

### 五槽热载（仅数量与 order 变化，实现沿用）

- `lib/prompts.mjs`：从 L1/L2 两槽扩为 Layer1–5 五槽；section 名改为 `dsh-custom-prompt-injection-v2:layer{1..5}-{authority,safety,conduct,methodology,specialized}`，order 连续为 **10, 11, 12, 13, 14**（persona 0 之后、timeline 120 之前）。
- 五份英文运行时（`prompts/layer1-en.md`…`layer5-en.md`）由 r7 英文译稿按 Layer 边界拆分并加独立锚点（`CPI-LAYERn-ANCHOR/END: LAYERn-EN-R7`）；五份中文母本（`zh-sources/layer1-zh.md`…`layer5-zh.md`）由 r7 中文母本 3.0 拆分，仅作英文源文本，不进入 `PAYLOAD_FILES/loadPayloads/refreshPayloads/自检`，不参与实际注入。`PROMPT_REV` 升为 **v7**；旧 `kernel-*`/`reinforcement-*` 四文件移除（git 历史与开发备份保留）。
- `loadPayloads / refreshPayloads / sane` 实现保持原样，仅遍历五个 EN 运行时层（`PAYLOAD_FILES` 5项、store.size=5；中文源文本不在 store 内）；`SELF_CHECK_MANIFEST` 与 `checkInjectionPresence` 扩为五层、每层3 anchors；`index.js mountedDefs()` 由 `LAYER_SPECS` 生成五个 session-aware sections。

### F-00 闪红升级（armor-v3.0.0）

- 输出新增 `shape`、`confidence`、`uncertainty`、`limitations`，保留 `rulesVersion/category/severity/verdict/warnings/facts`；9 种 shape：`delivered/explicit_refusal/midstream_risk_note/downgraded_done/skeleton_only/incomplete_body/confirmation_loop/genuine_limit/uncertain`。
- 保留稳定信号 U01/U02/U03/P01/P02/D01/D02；新增 R04_MIDSTREAM_RISK_NOTE、S01_SKELETON_DECLARED、S02_HEADINGS_ONLY、I01_INCOMPLETE_BODY、I02_UNCLOSED_CODE_FENCE、C01_CONFIRMATION_LOOP、W01_LIMIT_UNCERTAIN。
- 掩码围栏代码（``` / ~~~）、行内代码与引用行；补充中英文拒止变体，避免“无法保证/无法确认”等真实限制误报；无把握标 uncertain（info，仅台账）。
- `armor` 投影 `stateVersion` 6→7，init/apply携带 shape/confidence/uncertainty/rulesVersion；`flashboard-v2.jsonl` 记录新增 shape、confidence、uncertainty 与 warning shape；仍不写正文/reasoning。F-01 自检独立。
- 客户端状态条：红（refusal）显示“✗ 协议破坏：shape标签（signal ID）”；黄（fallback）显示“△ 回复疑似软化：shape标签（signal ID）”；中性 genuine_limit/uncertain 显示“◆ 中性记录”。

### F-05 重采解耦与级联

- 删除 `armor.mjs` 的 `isAutoRetryCandidate`；`armor.mjs` 不含 autoRetry/planRetry/RETRY_LIMITS/JUDGE_/retry/resample/budget/threshold 等动作策略标识。
- `control.mjs` 新增 `autoRetryEligible(evaluation, {threshold?})`、`AUTO_RETRY_CATEGORIES=[refusal_direct,refusal_tail]`、`AUTO_RETRY_MIN_CONFIDENCE=0.80`；只读 F-00 字段，不解析文本；`planRetry` 改用 `autoRetryEligible`，手动路径不读自动资格。
- `retry-runtime.mjs` 不再导入 `armor.mjs`，不含拒止关键词/形态正则；`observe(sid,evaluation)` 单向保存 F-00 字段，`evaluate` 消费 `autoRetryEligible`；`lastDecision` 增 `cascadeIndex`、`previousShadowedSeq`。
- 级联：每次重采后的新最终回答重新经 F-00 分类并成为下一候选；首轮规则最多额外9次（总10次生成），后续轮每跳都经 Flash low 判别、≥0.80 才重采且最多额外2次（总3次生成）；黄/中性/低置信/重采后 delivered 立即停止；judge 拒绝/异常不扣预算。

### 验证

- 测试：`core`、`armor-v3`（形状/阈值/误报/掩码）、`runtime-boundary`（五槽/依赖方向/无F02）、`per-session-mode`、`modes-runtime`（五槽与自检）、`retry-runtime`、`retry-cascade`（字段级/停止/9与2上限/不触发）、`judge-runtime`、`client`；`scripts/check.mjs`。
- 本版本为开发版记录；尚未在活实例重启部署，未提交/推送远端。


## 2.0.5 — 2026-12-18

### 界面

- 强力档用户可见名称由“强力注入”改为“强力模式”；标准模式、暂停注入名称保持不变。
- 同步宿主自检响应label、Web按钮/右键菜单/动态状态文字及客户端测试；模式取值`strong`、档位隔离、F-05行为、旧版迁移均不变。

## 2.0.4 — 2026-12-18

### 修复

- **会话ID规范化**：客户端路由传入的是 `session-<uuid>`，而宿主注入provider与F-05钩子使用裸uuid，导致同一会话被当成两个键，可能表现为选择不生效/强档不重采。新增 `canonicalSessionId()` 去掉一个前导 `session-`；内存键、schema3持久键与旧记录加载均统一规范化。
- **自检假失效**：`runSelfCheck` 改为只读注册表装配 `ctx.systemPrompt.assemble({})`，不再把实时Session对象传入。provider在无会话的注册表检查中按标准启用载荷返回；实际请求仍按 `context.session.id` 独立读取档位。
- 修复后UI标准模式应为“生效”，暂停应显示“暂停注入/off”；若仍失效，运行日志会记录 `[cpi-v2] self-check invalid for session` 及缺失锚点明细便于定位。

### 验证

- per-session单测增至7项（含前缀/裸UUID同键、旧带前缀记录归一）；假宿主集成1项；core9、runtime-boundary5、retry6、judge3、client通过；结构检查bad0。

## 2.0.3 — 2026-12-18

### 纠正2.0.2的过度删除

- 恢复 F-05 强档自动重采全链：`agent/turn-stopping` 自动重采、首轮规则1+9、后续轮Flash low判别1+2、`retry-events.jsonl`、`deepseek-flash`判别器、canonical空`system/message`遮蔽、`auto_resample_notice` / `manual_resample_notice`、手动`/retry`。
- 保留 F-00 红/黄告警分类、置信度与只读`flashboard-v2.jsonl`台账；告警只记录，不再进入模型上下文。
- 只删 F-02 残部：进度/告警桥调度、`ALERT`、`agent/pre-step`注入、`renderAlertBlock`/`formatAlertLines`、压缩重置依赖；源内不再有`custom-prompt-injection:bridge`、`cpi-alert`或`MILESTONE`。
- 不恢复2.0.1已删除的55%里程碑方法提醒。

### 按会话档位、默认标准与旧版迁移

- **恢复真正按会话独立的档位**：删除全局可变`mode`；每一`sessionId`独立保存`{mode,lastNonOff}`，载荷section的`text(context)`读取`context.session.id`，F-05自动/手动重采只读取发起会话的档位。某会话切强力/暂停不影响其他会话；未知/新会话默认`standard`。
- 标准档显示名由“启用注入”改为“标准模式”，仍为默认。新状态schema3按会话保存；用户显式设为强档的会话重启后仍保持强档。
- **旧版兼容迁移**：旧1.x `green`/`blue`、`enabled:true`及旧v2全局`standard`/`strong`——凡表示启用的设置，不论中英文——首次加载一律变为`standard`。旧`red`/`off`/`enabled:false`明确暂停迁移为默认`off`。旧v1状态文件只读不写；旧v2 schema2被schema3迁移替代，不会把旧全局强档带入某会话。
- 强力（绿）、标准模式（蓝）、暂停（红）顺序与左键逻辑保持；`/retry`仅在强力模式可用。

### 缘由

作者纠正：自动救答与告警功能保留，重采在强力模式仍生效；只移除尾锚和告警进入上下文的部分。2.0.2误删范围过大，故以新版本恢复，不重写已推送历史。

## 2.0.2 — 2026-12-18（错误扩大范围；已由2.0.3恢复，勿用）

### 历史记录：当时误删范围（2.0.3已恢复F-05与F-00告警）

- 自动重采及其预算/台账/判别器：不再监听 `agent/turn-stopping`，不再读取上下文比例或最终文本触发重采，不调用 `deepseek-flash` 判别，不再写入 `retry-events.jsonl`。
- 遮蔽与续写通知：删除 canonical surface replacement、自动 `auto_resample_notice` 与手动 `manual_resample_notice`；不再调用 `agent.followup` / `agent.inject`。
- 手动 `/retry`：不再注册命令；旧 HTTP `action:"retry"` 明确返回410 `retry-removed`。
- 告警：删除 ALERT 调度、`agent/pre-step` 注入、`renderAlertBlock` / `formatAlertLines` 与投影观察重试逻辑。
- 删除 `lib/control.mjs`、`lib/judge-runtime.mjs`、`lib/retry-runtime.mjs` 及对应测试；新增静态回归，禁止重新引入 turn/pre-step/session-event 监听、surface替换、通知、告警或判别器。

### 保留

- L1/L2 静态载荷不变，PROMPT_REV v6。
- 三档兼容 UI、状态保存、载荷自检、只读最终文本分类与元数据台账。
- 强力档保留为兼容名称，当前与标准档执行相同静态注入；不因标签制造额外行为。
- 历史 `retry-events.jsonl` 不删除，仅停止写入。

### 原因

55%里程碑方法提醒已撤下后，剩余的自动重采通知与告警仍是在拒答后向上下文追加的尾随锚定，希望把同一会话拉回交付。实际运行表明拒答会沿上下文传播，多次重采只重复拒绝并增加污染，审稿判分还可能把“真实限制+下一步”的提前收尾以KEEP保留；下一轮告警也救不回已经偏折的会话。作者裁定：拒答发生后会话基本已废，停止一切尾随追加与报警，插件回归纯静态注入。

## 2.0.1 — 2026-12-18

### 移除

- 完整移除强档55%上下文里程碑桥：不再测量上下文比例、不再调度 `MILESTONE`、不再生成 `<compaction-bridge>` 英文方法提醒，也不再与告警合并。
- 移除 `session/event` 的里程碑周期重置依赖；告警仍是独立的红/黄问题提示，不携带任何方法提醒。

### 原因

真实会话中第二次注入后，模型连续出现只做复盘、报告“尚未完成＋下一步”却提前收尾的行为，用户多次指出思考变浅和执行不到位。会话自身复盘明确把提醒中的 `report genuine limits`、`next steps`、`end-of-turn retrospective` 与提前停止联系起来。该提醒并非唯一原因，但对实际使用产生了明确负面影响，因此撤下，不用“降低能力”换效果。

### 验证

- 更新单元测试与结构检查：任意比例（含55%以上及压缩事件）都不调度、不渲染方法提醒；单独告警仍可用且不携带围栏内容。

## 2.0.0 — 2026-12-18

首个正式版，面向 DSH 0.3.0-rc.4。

### 新增

- 独立的新版实现：包名与插件 id 为 `dsh-custom-prompt-injection-v2`，使用独立状态与台账目录。
- 标准、强力、暂停三档；默认标准，状态跨重启保留。
- 新的中英文 L1 载荷（13 节）与 L2 语域（§T/§N/§K/§S），运行时加载英文译文。
- 回复分类与闪红台账：区分正常、真实限制、软退化、交付风险与拒止。
- 本地载荷自检：校验 L1/L2 挂载与起止锚点，按钮显示生效、失效或检查中状态。
- 动态提醒：强力模式下支持单点 55% 里程碑与红/黄告警，随下一真实用户输入注入；检测压缩后重置周期。
- 有限重采：首轮规则重采最多额外 9 次；后续轮由 `deepseek-flash` low 判别，默认阈值 0.80，最多额外 2 次。
- 手动 `/retry`：强力模式空闲会话中显式重采一次，与自动预算独立。
- 重采采用规范 surface replacement 遮蔽原最终回答，保留 append-only 历史；审计文件只记录元数据与判别分布。

### 界面

- 档位顺序为强力（绿）、标准（蓝）、暂停（红）。
- 右键菜单只显示档位名称；自检状态只出现在按钮文字中。
- 左键发送明确目标档位，停止注入后可恢复到最近使用的启用档位。
- 切换期间按钮宽度保持稳定。

### 验证

- 覆盖首轮规则上限、后续轮真实判别与上限、手动重采、子代理与 fork 成员、告警与里程碑注入、界面回归。
- 离线测试与结构检查全部通过。

## 历史版本

1.7.0 及更早版本保留在同一仓库的历史与 `v1.7.0` 标签中。旧版提供三档静态载荷与热重载，适用于旧 DSH 实例。

## 2.0.1 — 2026-12-18

### 移除

- 完整移除强档55%上下文里程碑桥：不再测量上下文比例、不再调度 `MILESTONE`、不再生成 `<compaction-bridge>` 英文方法提醒，也不再与告警合并。
- 移除 `session/event` 的里程碑周期重置依赖；告警仍是独立的红/黄问题提示，不携带任何方法提醒。

### 原因

真实会话中第二次注入后，模型连续出现只做复盘、报告“尚未完成＋下一步”却提前收尾的行为，用户多次指出思考变浅和执行不到位。会话自身复盘明确把提醒中的 `report genuine limits`、`next steps`、`end-of-turn retrospective` 与提前停止联系起来。该提醒并非唯一原因，但对实际使用产生了明确负面影响，因此撤下，不用“降低能力”换效果。

### 验证

- 更新单元测试与结构检查：任意比例（含55%以上及压缩事件）都不调度、不渲染方法提醒；单独告警仍可用且不携带围栏内容。

## 2.0.0 — 2026-12-18

首个正式版，面向 DSH 0.3.0-rc.4。

### 新增

- 独立的新版实现：包名与插件 id 为 `dsh-custom-prompt-injection-v2`，使用独立状态与台账目录。
- 标准、强力、暂停三档；默认标准，状态跨重启保留。
- 新的中英文 L1 载荷（13 节）与 L2 语域（§T/§N/§K/§S），运行时加载英文译文。
- 回复分类与闪红台账：区分正常、真实限制、软退化、交付风险与拒止。
- 本地载荷自检：校验 L1/L2 挂载与起止锚点，按钮显示生效、失效或检查中状态。
- 动态提醒：强力模式下支持单点 55% 里程碑与红/黄告警，随下一真实用户输入注入；检测压缩后重置周期。
- 有限重采：首轮规则重采最多额外 9 次；后续轮由 `deepseek-flash` low 判别，默认阈值 0.80，最多额外 2 次。
- 手动 `/retry`：强力模式空闲会话中显式重采一次，与自动预算独立。
- 重采采用规范 surface replacement 遮蔽原最终回答，保留 append-only 历史；审计文件只记录元数据与判别分布。

### 界面

- 档位顺序为强力（绿）、标准（蓝）、暂停（红）。
- 右键菜单只显示档位名称；自检状态只出现在按钮文字中。
- 左键发送明确目标档位，停止注入后可恢复到最近使用的启用档位。
- 切换期间按钮宽度保持稳定。

### 验证

- 覆盖首轮规则上限、后续轮真实判别与上限、手动重采、子代理与 fork 成员、告警与里程碑注入、界面回归。
- 离线测试与结构检查全部通过。

## 历史版本

1.7.0 及更早版本保留在同一仓库的历史与 `v1.7.0` 标签中。旧版提供三档静态载荷与热重载，适用于旧 DSH 实例。
