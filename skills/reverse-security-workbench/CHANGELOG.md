# CHANGELOG｜reverse-security-workbench（v0.4 起；v0.1–v0.3 原名为 reverse-implementation-forensics）

## v0.4 — 2026-12-22｜更名逆向与安全研究工作台，六个相邻域合订为一份按需附件（当前草稿）

依据：用户指出其余六个5.1子域不常用，单独建技能浪费且难以逐一审阅；授权在本工作区沙箱修订草案，改为一个重型工作台、其他子域以附件进入。本稿只在`.sandbox/reverse-implementation-forensics-revision-20261221/staging/reverse-security-workbench/`；v0.3副本、桌面归档、live、指令、载荷未改。

### 改动
- 名称与定位：`reverse-implementation-forensics`→`reverse-security-workbench`；标题《逆向与安全研究工作台（索引入口）》；description由198字符扩为266字符，保留逆向与工程复现主体并列出相邻六域触发与授权边界。
- 新增`references/10-adjacent-security-domains.md`（v0.4唯一新增方法附件）：10.1抓包与协议分析、10.2漏洞发现与验证、10.3固件与硬件提取、10.4公开资源获取、10.5提示词红队与评估、10.6云与容器探测。每节写明触发、起步与工具、执行、交付、自检、分支与边界；共用主技能证据账本/副本隔离/复现/停止纪律，不新增另一套脚本或工具本体。
- `SKILL.md`§0补授权不自动扩大条款；§1最小纪律沿用；§2章节索引增加一行10-adjacent按需入口（普通逆向、补丁、重打包、工程复现不读）；§3新增相邻六域任务分流，不把纯逆向M1–M5强加给其他子域。章节索引表由2表保持2表，仅增一行。
- `README.md`更新名称、状态、§1.1扩展说明、包内索引与校验状态。

### 明确未改
- `references/00–09`十份核心方法、`assets/tool_catalog.json`60条、4模板、3个Python脚本与v0.3逐字节相同。
- 不新建六套技能、六份主入口、六份工具目录或模板；不把5.1.1以外各域独立常驻；不复制第三方工具、代码、镜像或样本。
- 各节仅适用各自授权范围：抓包不授权改写第三方流量，漏洞验证不越权，固件操作先备份可回滚，公开采集不绕过付费/DRM，提示评估限受控目标，云容器限获准账号/集群。
- 本稿未经独立行为实测、未部署live；工具目录仍是原逆向60条，新附件候选工具须现场盘点，缺失如实记录。

### 校验
- `skill-health.cjs`退出0：frontmatter合法、description 266字符、主文件2张表无破列、围栏配平。
- 新包由v0.3的21文件增为22文件；`SKILL.md` 10,173字节，SHA-256 `810561e1b6e90f416b48094f4a6ee82fd2e153505ab1d390695d5015690383f4`；新增附件11,702字节、59行。最终包字节数、文件清单与整树哈希以同任务目录`REVISION-MANIFEST-v0.4.json`为准。
- 全包18个Markdown、29张表列数一致、无替换字符；新附件11,702字节、59行。`assets/tool_catalog.json`仍为`re-tool-catalog/1`、60条；3个Python脚本`--help`退出0，`re_toolcheck.py --json`退出0。
- 与v0.3逐文件比较：仅新增`references/10-adjacent-security-domains.md`，修改`SKILL.md`、`README.md`、`CHANGELOG.md`；其余18文件逐字节相同，旧v0.3包未变（树哈希仍`f8a25df0…`）。
- 限制：仅结构与文件校验；未对六个相邻域做真实工具/目标行为实测，未安装新工具，未投放live；桌面v0.2归档与全部live技能、全局/工作区指令、载荷均未改。

## v0.3 — 2026-12-21｜桌面取证、运行身份与可选IG5证据（历史草稿）

依据：用户问“IG5对桌面逆向技能草稿是否有帮助”，随后指定桌面工作区草稿并授权复制到本工作区沙箱修订。对IG5 v1.6.3只读对照后，只补草稿的操作性缺口；不安装、不运行IG5，不把草稿变成ig5_*工具手册，桌面原件未改。

### 新增/修订
- 01-evidence-ledger：新增§5.1可变分析对象修订与失效（构建哈希/对象修订/快照ID绑定；重开、换引擎、写补丁后的stale；ok/partial/truncated/unsupported/error；提交作业≠完成）。
- 03-dynamic-lab：新增§3.1运行身份、暂停上下文与资源所有权（run-id、进程/模块/暂停序号、控制者移交、清理unknown）；§7.1动态未命中分未触发/观测器失败/窗口不足/覆盖内阴性；§7输出字段同步。
- 04-static-and-artifacts：新增§4桌面多组件—场景—观测矩阵（主PE、Electron/JS包、原生addon/helper DLL、broker/worker；启动方式/输入触发/观测通道；目标自报≠跨层事实）；原§4/§5顺延为§5/§6。
- 07-verification-and-handoff：审计清单增加动态阴性分级与调试/注入/自动探针资源收尾检查；HANDOFF模板加活动运行/清理状态；验收模板加未命中分类。
- 02-toolchain、assets/tool_catalog.json：拆分Mergen与IG5；IG5改为可选Windows x64集成工作台，注明完整包、CC-BY-NC-SA-4.0、平台限制、不随包/不默认Full-Auto；目录59→60条。
- SKILL.md：最小纪律新增第6条“运行有身份，观察有时效”；更新01/03/04索引与小节提示、工具目录60条、v0.3草稿标记；核心定位、模式、工具装卸载声明与脚本命令不变。
- README：v0.3状态、索引、增量、校验与来源；保留并重编号v0.2历史。

### 文件与边界
- 修改：SKILL.md、README.md、CHANGELOG.md、references/{01-evidence-ledger,02-toolchain,03-dynamic-lab,04-static-and-artifacts,07-verification-and-handoff}.md、assets/tool_catalog.json、assets/templates/{handoff,acceptance}.md。
- 未改：scripts/*.py（与v0.1逐字节相同）、references/{00,05,06,08,09}-*.md及其余模板、桌面原件。
- 校验：skill-health退出0，description198字符，全部17个Markdown共29张表一致，re_* --help与re_toolcheck --json退出0；v0.3 SKILL.md SHA-256 89835087d7a7a597c496882e2f1f567338f715e829f2b83dd3caf58903bcb534。未在真实RON工程/IG5安装上端到端验证。

## v0.2 — 2026-12-21｜工程目的优先修订（历史草稿）

依据：用户明确核心“逆向是手段，工程是目的”，及v0.1在bgutil POT服务、node-canvas原生扩展上的实证穿行（见桌面实证测试报告）。

### 定位变更
- 主入口与00改为工程结果导向：默认成功是可用成果/可执行工程决定，不是全量源码或字节级同构。
- 新增参考文献09-engineering-outcomes.md：工程结果表、证据充分性、RON类编译成品交接重建开发环境/可用Mod路线、交付目录、实测纪律。
- 模式从M1–M4调整为M1工程复现/接管（默认，RON类）、M2再实现/更优、M3实际逻辑符合预期、M4回归定位、M5纯研究/开源评审。

### 经实测补强
- 新增R0–R3样本/构建溯源等级，进01、07、HANDOFF/验收模板。
- 假设要求原子可判伪；先保存预测再开源码/标准答案；错误/不确定不删；不合成虚假单一准确率。
- 将setParseFont/DOMMatrix案例写入08：原生导出仅证暴露，不等于活跃调用。
- 07新增工程可交付性验收与六维工程质量评价；模板补工程目的、可用结果、溯源等级、未恢复但不阻断项。
- 显式记录样本偏易、静态/源码对照≠端到端、yt-dlp环境阻塞排除评分等试验边界。

### 文件
- 修改：SKILL.md、README.md、references/00-methodology.md、01-evidence-ledger.md、07-verification-and-handoff.md、08-failure-atlas.md、assets/templates/{behavior-spec,oss-comparison,acceptance,handoff}.md。
- 新增：references/09-engineering-outcomes.md、CHANGELOG.md。
- 未改：scripts/*.py、assets/tool_catalog.json、references/02–06；工具测试沿用v0.1。未动live技能或任何RON文件。

## v0.1 — 2026-12-21｜首个待审阅草稿

- 原创索引式技能：8章按需读取、4模板、3个Python标准库工具、59条外部工具目录；不打包第三方工具。
- 开发期校验：skill-health通过，description192字符；re_case 29项用例通过；manifest/toolcheck自测通过。
- 实证：bgutil四JS隔离重建逐字节一致、预测命中；canvas.node导出/行为与源码宏观一致、setParseFont推断过强记inconclusive；原件哈希全程未改。
- SKILL.md v0.1 SHA-256：A5D170E19BC17F250F92977F1F91C4F28968CB9B464F71B30D45913DB54693EF。
