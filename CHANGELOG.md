# Changelog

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
