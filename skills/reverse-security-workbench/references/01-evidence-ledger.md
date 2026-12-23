# 章节 01｜案例、证据与假设账本

> 在读入任何样本、运行任何工具前读。目标：让每个结论可追溯到原始产物，让旧误判可被关闭而不再循环。

## 1. 先建立案件，不先改文件

建议工作根放在独立取证目录（临时目录或用户指定位置），不要把输出写进被分析的原目录或线上 skills。一个案件至少包含：

- 原件：完全不动，只存路径/版本/哈希。需要修改时复制出工作副本。
- artifacts/：只追加的原始证据：快照 JSON、命令 stdout/stderr、截取日志、pcap、截图、内存清单、结构解析结果等。大文件只登记路径/哈希，不塞入 ledger。
- ledger.jsonl 与 case.json：由 scripts/re_case.py 管理，不手改。
- reports/：由证据生成的规格、卷宗、验收、交接；可以多版本，但不得覆盖原始产物。

示意命令（实际路径用现场路径；先读 --help）：

    python <技能目录>/scripts/re_case.py init --root <案件目录> --title <标题> --goal <研究问题> --scope <允许/禁止范围> --authorization <自有软件或授权依据> --target <软件名/版本>
    python <技能目录>/scripts/re_manifest.py snapshot --root <原件或目录> --out <案件目录>/artifacts/00-baseline.json
    python <技能目录>/scripts/re_case.py verify --root <案件目录>

如任务只是轻量行为核对，可省去完整案件目录，但仍遵守原件只读、原始输出留盘、观察与推断分开；一旦进入补丁、长程分析或多轮协作，升级为正式账本。

## 2. 两种哈希，两种问题

- **re_manifest.py snapshot**：对文件/目录树保存相对路径、类型、字节数、SHA-256、mtime。用于证明“开始时是什么”“补丁后哪些字节变了”“清理产物是否误改附近文件”。自动跳过输出清单自身；不跟随符号链接。不要默认把含凭据的个人目录整个快照，只指向案件允许的样本/构建目录。
- **re_case.py record --artifact**：把某份原始证据登记到结论记录，记录当时字节数/SHA-256；以后 verify 可检测证据被改。artifact 必须是案件根内的已有文件，因此先把原始输出安全保存到 artifacts。
- snapshot 的 mtime 变化但内容哈希未变属于 metadata-only；内容或存在性变化不能被“应该没事”覆盖，必须解释来源或回滚。
- 清单/哈希只证明完整性与同一性，不证明内容真实、合法或结论正确。恶意软件也可能有稳定哈希。

修改授权副本后的基本闭环：

    snapshot before → 记录计划（change/planned）→ 仅改副本 → snapshot after → diff → 实际运行验证并保存输出 → 记录 change/implemented → 记录 observation → 记录 change/verified（based-on 对应验证记录）

## 3. 账本记录类型

| kind | 用来记什么 | 初始状态 | 其他允许状态 | 典型依据 |
|---|---|---|---|---|
| question | 尚待回答的明确问题/阻塞 | open | answered, blocked, superseded | 范围/前人结论/新矛盾 |
| observation | 一次真实运行/检查得到的原始事实 | recorded | superseded | 原始输出 artifact；至少需来源/命令 |
| hypothesis | 对观察的候选机制解释，不是事实 | proposed | supported, rejected, inconclusive, superseded | 支持/反对观察 id；开源参照只能辅助 |
| decision | 选路、范围、架构或停止决定 | accepted | superseded | 目标/约束/证据 id |
| reference | 外部规范、文档、开源实现对照 | info | supported, rejected, superseded | URL/版本/许可证/对照矩阵 |
| change | 计划或已实施的规格/代码/副本补丁 | planned | implemented, verified, failed, superseded | 验证 observation/验收 decision |
| risk | 未决风险、限制、回滚/缓解事项 | open | mitigated, accepted, closed, superseded | 证据/缓解情况 |

状态不是“模型觉得像真的”的置信度装饰。建议口径：

- **observation/recorded**：工具/人工确实看到并保留原始输出；不因来自权威就升级为普遍事实。
- **supported**：多项独立证据与该假设一致，且已排除明显替代解释；仍限定版本/条件。不要写 proven。
- **inconclusive**：证据不足或相互冲突，保留竞争解释。
- **rejected**：有反例/判别实验否定；保留旧记录并说明，勿删除。
- **verified**：实现/补丁通过预先定义的独立验收；只指验收覆盖，不指所有输入正确。
- confidence high/medium/low 是可选的粗粒度；不要用百分数制造精确幻觉，高置信不能弥补没有原始产物。

## 4. 追加、关联、替代

每个事实一条记录，id 唯一，如 Q-001、O-001、H-001、R-001、D-001、C-001、K-001。新信息追加新 id，绝不编辑旧行。旧结论变化用新记录并加 --supersedes 旧id；新证据用于支持/反驳用 --based-on 逗号分隔多个id。

    python <技能目录>/scripts/re_case.py record --root <案件> --id O-001 --kind observation --statement "版本 A 的启动参数 X 使配置文件 Y 被读取" --source "隔离靶机运行 R1" --command "<真实可复核命令或运行标签>" --artifact artifacts/run1/process-monitor.csv --confidence high --tag runtime,config
    python <技能目录>/scripts/re_case.py record --root <案件> --id H-001 --kind hypothesis --statement "配置 Y 优先由环境变量覆盖，缺失时回退内置默认" --based-on O-001 --confidence medium
    python <技能目录>/scripts/re_case.py record --root <案件> --id O-002 --kind observation --statement "移除环境变量并重启后仍读取同一路径，H-001 的覆盖预测未出现" --source "隔离靶机运行 R2" --artifact artifacts/run2/procmon.csv --confidence high
    python <技能目录>/scripts/re_case.py record --root <案件> --id H-002 --kind hypothesis --status inconclusive --statement "环境变量覆盖可能仅作用于另一个启动入口，尚未判别" --supersedes H-001 --based-on O-001,O-002
    python <技能目录>/scripts/re_case.py status --root <案件>
    python <技能目录>/scripts/re_case.py report --root <案件> --out reports/dossier.md
    python <技能目录>/scripts/re_case.py verify --root <案件>

解释：H-001 被新 id H-002 inconclusive 替代，旧记录不删除；报告保留可审计轨迹。若状态超出该 kind 允许值，脚本拒绝。verified change 必须给 --based-on；观察至少给 artifact 或 source，优先两者兼有。

## 5. 原始产物最低质量

- **可定位**：文件路径、运行标签、工具/版本、原始命令、开始结束时间、目标哈希/构建。地址写模块基址+RVA/相对于构建的标记，不只写绝对 VA。
- **原始优先**：保存工具原样 stdout/stderr/退出码/原始 JSON/CSV/pcap/截图，再写人读摘要；摘要与原始分开。不要把模型生成的解释粘成 observation。
- **足够上下文**：输入样本/参数、配置、环境、基线、成功与失败对照。只有成功日志不能估计失败率；要报分母与总尝试。
- **可脱敏副本**：凭据/token/个人数据不写进报告和 ledger；需要保留原始证据时隔离保管、控制访问，笔记只写占位符。哈希可以保留但不要哈希密码/密钥作为证据。
- **禁止伪证**：mock、合成测试数据、假 DNS/HTTP、模型推测均须标 synthetic/proposed；不得冒充工具真实返回。UI 显示“已生效N条”只证明界面/配置计数，不等于模型或目标功能生效；若要宣称行为，需实际端到端运行输出。

### 5.1 可变分析对象的修订与失效

文件哈希固定的是输入字节；反汇编数据库、任务快照、调试会话、持久化补丁是随时间变化的对象。涉及这些状态时，除目标哈希外再记录对象 ID、修订号/快照 ID、生成工具及适用时间点。

- **绑定**：每次引用函数、字符串、结构或补丁定位时，绑定当时的目标构建、对象修订和快照 ID；旧修订的地址、类型或结论不能默认为新修订仍相同。
- **失效**：重开目标、切换引擎/数据库、应用补丁或重新分析后，旧分析快照、符号缓存与自动生成的导出可能已 `stale`；重新读取或标失效，不把旧地址直接写回新会话。进程重启、继续运行或重新附加后的寄存器/内存/暂停上下文也须重新取证（见 03 §3.1）。
- **分段完成状态**：结果按章节记 `ok / partial / truncated / unsupported / error` 并注明来源；`partial` 或 `truncated` 可以作带边界说明的局部证据，不能写成完整结论。后台任务“已提交/已排队”不等于已完成，以实际返回和落盘结果为准。

## 6. 反例驱动与结论校准

对每个关键判断问：什么观察会使它错误？有哪些更简单的解释（缓存、旧文件、默认行为、免费分支、基线本来成功、工具误报、观察者偏差）？有没有做阴性对照、合法基线、版本对照？样本量小、平台/热帖/自述只能产生假设。报告不得把“没发现”写“没有”，把“无法验证”写“通过”。

## 7. 收口与复制

在阶段结束运行 status/verify/report。生成的 dossier 是当前账本的导出，不替代对原始产物的审阅；新证据追加后重新生成。把 reports/、ledger.jsonl 哈希与未决问题交给验收者/后续会话。出现哈希链或 artifact 校验失败时先保留现场、停手查明原因，不手改 ledger 掩盖。

## 8. 样本/构建溯源等级（工程结论必须带的限定）

| 等级 | 判据 | 允许的结论 | 禁止夸大为 |
|---|---|---|---|
| **R3** | 从仓库/来源源码在隔离目录重建，产物与待研究成品逐字节一致；或可信供应链固定哈希/签名且来源一一对应 | 可把该源码/构建链作为该成品直接真值 | 源码正确不代表无缺陷；未测行为仍未知 |
| **R2** | 导出、版本、字符串、行为、包元数据与声明源码强对齐，但未成功重编验证逐字节对应 | 语义/机制高度一致（限定版本/平台）；供应链未认证 | “已验证该二进制由这份源码编译而来” |
| **R1** | 只有包版本/提交标签/时间戳等元数据，无重建或强行为对齐 | 记为待验来源线索 | 用git HEAD直接背书一个被忽略/未跟踪的构建目录 |
| **R0** | 来源不明、同名多份、被覆盖或证据不足 | 不把来源当事实；先保全/识别 | 用“最新源码”解释任意旧/未知产物 |

- 结论/交接模板写 R 等级。R3 的隔离重建要保留源/工具版本、命令、输出哈希或对照记录；不能写回原成品目录。R2 应写清哪些对齐、哪些未验。构建目录被.gitignore忽略或不在git跟踪只提醒核实对应关系，不自动等于R0；隔离重建是消除该疑点的强手段。
- 若研究目的只是工程利用且 R0 风险可接受，仍可基于行为取证交付（例如纯黑盒协议规格），但写清未认证来源/仅行为等价，不能声称源码级机制已证。

## 9. 原子假设与延迟真值

- **一条 hypothesis 只写一个可判伪命题。** 例如“export X存在于原生模块”“当前包装层确实调用X”“X影响最终输出”分开登记，各有证据/状态；不要把整个架构猜测塞一句，否则部分命中部分错误无法判定。
- **预测先于答案。** 有对应源码/权威真值时，先保存 predictions-before-source 文件或逐条 hypothesis，只基于源码前可观察证据写预测与置信；再打开真值。核对后用 supported/rejected/inconclusive 更新，不删错误预测。
- **命中/部分/错误/未验证分别记。** 可做小样本矩阵，但不要将粒度不等的簇合成为一个漂亮准确率。记录环境/样本偏易、工具限制；采样外推另标。
- **代表性反例：** 导出/钩子/字符串只证明被暴露或可能使用，不能单独证明当前活跃调用；包装层与源码/运行轨迹联动才可信。能重建时优先隔离重建；不能则R2并诚实注记。

