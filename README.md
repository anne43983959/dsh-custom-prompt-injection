# DSH 自定义提示词注入 v2

面向 DeepSeek Harness 0.3.0-rc.4 的系统提示词插件。它在启用的会话中挂载英文 L1 行为准则与 L2 写作语域，并在强力模式下对高置信无益拒止执行有限的同轮重采。

本仓库由旧版 1.7.0 继续发布。当前版本 **2.0.4**；1.x 保留在同一仓库的历史与标签中，本地旧副本可继续服务旧 DSH 实例。

## 模式

| 模式 | 按钮颜色 | 行为 |
|---|---|---|
| 强力 `strong` | 绿 | 挂载 L1 + L2、只读分类；启用 F-05 自动重采、判别器与手动 `/retry` |
| 标准 `standard` | 蓝 | 默认档。挂载 L1 + L2、只读分类与自检；不重采 |
| 暂停 `off` | 红 | 不挂载载荷；不记录新分类 |

**档位按会话独立保存**：每个会话用自己的 `sessionId` 记录当前档位与最近非暂停档位；新会话、未知会话默认标准模式。某一会话切到强力或暂停只影响该会话，其他会话的注入与 F-05 判定保持不变。右键菜单静态顺序为强力注入、标准模式、暂停注入；左键在暂停与最近使用的非暂停档位之间切换。按钮文字显示本会话档位和自检状态。

## 载荷

- **L1**：13节。中文母本 `prompts/kernel-zh.md`，运行时译文 `prompts/kernel-en.md`。涵盖用户权威、资产与环境保护、工具纪律、证据与推断、交付标准、规划复盘、沟通、语言、核验与常见偏差。
- **L2**：四章。§T 奸奇（知识、技术、权谋，含 D1–D5 技术域）、§N 纳垢（腐坏与畸变）、§K 恐虐（战争与冲击）、§S 色孽（直感、通俗的欲望与感官写作）。中文母本 `prompts/reinforcement-zh.md`，运行时译文 `prompts/reinforcement-en.md`。名称只作语域代号。

2.0.4 不改载荷，`PROMPT_REV` 仍为 v6。

## 回复分类与告警台账（只读）

分类器只读取最终 assistant 的 `text` 块，忽略 reasoning 与工具块。类别包括 `pass`、`limit_notice`（真实限制，中性）、`soft_fallback`、`delivery_risk`、`refusal_direct`、`refusal_tail`。

红/黄告警只作为本地分类结果与 `flashboard-v2.jsonl` 台账记录，供观察和统计；**不再调度、不渲染、不注入模型上下文**。2.0.3 已删除全部 F-02 动态桥接锚：没有里程碑提醒、没有 `ALERT`、没有 `agent/pre-step` 注入、没有 `session/event` 周期重置。

## 强力模式的 F-05 有限重采

只处理整轮结束后最后一条可见回答，标准模式不启用。

- **会话第一轮**：规则判定为高置信红类即重采，不调用判别模型。最多额外9次，即总共最多10次生成。
- **后续轮次**：规则先筛出高置信红类，再调用 `deepseek-flash`、`reasoningEffort=low` 做二值判别。只发送最终回答原文（在前）与短标准，不收系统提示、工具历史或推理。输出预算8192 token，超时15秒；`P(RESAMPLE) ≥ 0.80` 才重采，最多额外2次，即总共最多3次生成。
- **异常处理**：判别失败、格式无效、低于阈值、超时、取消或预算耗尽都不重采，保留真实结果并记录诊断。

需要重采时，插件将最后一条被拒回答在模型可见 surface 中用 canonical 空 `system/message` 墓碑遮蔽，原 append-only 日志保留；随后追加插件来源 `cpi-retry` 的 `<auto_resample_notice>` 让模型在同一用户请求下继续生成一次。该通知只用于 F-05 重采，不是方法锚或告警，不含行为规训模板。尝试预算、判别分布与停止原因记入 `retry-events.jsonl`，不含正文与推理。

### 手动 `/retry`

强力模式且会话空闲时，用户可显式输入 `/retry`：遮蔽最后一条可见最终回答，追加 `<manual_resample_notice>` 并开启一次新生成。一次命令只触发一次，不循环，不占自动预算。标准模式不提供该命令。

## 旧版状态兼容迁移

- 旧1.x `green`／`blue`（启用注入中文/英文）、`enabled:true`，以及旧v2全局 `standard`／`strong`，在2.0.3首次加载时一律映射为**标准模式**，不保留旧强档或旧中文启用档位。
- 旧版的 `red`／`off`／`enabled:false` 表示明确暂停，迁移为新会话默认 `off`；用户之后可逐会话选择标准或强力。
- 新状态使用 schema3：默认档与每会话 `{mode,lastNonOff}` 分开持久化；旧v2的schema2全局状态只用于上述迁移，旧1.x状态文件只读不改。

## 2.0.4：修复按会话键与自检误判

- 统一会话ID：客户端带 `session-` 前缀的 `sessionId` 与宿主内部裸UUID规范化为同一键；旧schema3里已写成 `session-…` 的档位记录加载时自动归一，不丢失选择。
- 自检恢复只读注册表装配，不再把实时Session对象传回 `assemble()`；标准档/强档检查L1+L2锚点，暂停档显示off。
- 其余行为同2.0.3：强档F-05保留、F-02入上下文删除、F-00只读台账、按会话档位与旧启用档迁移标准。

## 2.0.3 与2.0.2的关系

- **2.0.3 恢复**：F-05 全部能力（自动重采、Flash判别器、canonical遮蔽、续写通知、手动 `/retry`）、F-00 告警分类与台账。
- **2.0.3 删除**：F-02尾随锚定/告警进入上下文的一切逻辑，包括残留的 `ALERT`、`agent/pre-step`、告警渲染；不新增任何方法锚。
- **2.0.2 是错误扩大删除范围的过渡版本**：误把F-05与F-00告警一并删掉，已在同仓库由2.0.3纠正；v2.0.2标签仅保留历史，不建议安装。
- 2.0.1 已删55%里程碑提醒；2.0.0 为独立包身份与新载荷首版。

## 安装

```powershell
$DSH_HOME = "<DSH home>"
$DSH = "<DSH 安装目录>/lib/bin.js"
$SOURCE = "<本仓库本地副本路径>"
node $DSH plugin --profile web add "link:$SOURCE"
```

修改宿主入口或客户端资源后需完全重启 DSH；浏览器可能还需强制刷新。旧本地副本与备份不要删除。

## 数据文件

位于 `$DSH_HOME/dsh-custom-prompt-injection-v2/`：

| 文件 | 内容 |
|---|---|
| `state.json` | schema3：按会话保存的当前档位、最近非暂停档位与默认档；新会话继承默认标准 |
| `flashboard-v2.jsonl` | 最终文本分类/告警台账，仅元数据 |
| `retry-events.jsonl` | 强力模式自动/手动重采的预算、判别分布、阈值与结果，仅元数据 |

## 验证

```bash
node tests/core.test.mjs
node tests/runtime-boundary.test.mjs
node tests/per-session-mode.test.mjs
node tests/modes-runtime.test.mjs
node tests/retry-runtime.test.mjs
node tests/judge-runtime.test.mjs
node tests/client.test.mjs
node scripts/check.mjs
```

覆盖：载荷锚点与自检；只读分类；档位按会话隔离与新会话默认标准；旧版中英文启用档迁移为standard、暂停保留off；强档首轮9次、后续判别2次上限、手动一次及通知/遮蔽；运行时边界确保F-05仍在而无F-02 pre-step/告警/尾锚；UI顺序、颜色、“标准模式”标签、默认标准、左右键与宽度。

## 已知边界

- 仅面向 DSH 0.3.0-rc.4；旧 DSH 使用1.x。
- 自动重采只针对最终可见回答；不因推理、流式片段或工具参数触发。拒答仍可能沿上下文传播，重采不保证救回会话。
- 红/黄告警仅本地记录，不再帮助下一次生成。
- 自检只确认本地已挂载的载荷与锚点，不检测下游是否过滤系统提示词。

## 许可

MIT，见 [LICENSE](LICENSE)。
