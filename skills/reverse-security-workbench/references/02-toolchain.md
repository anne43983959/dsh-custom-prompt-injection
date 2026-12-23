# 章节 02｜外部工具链与环境准备

> 读入时机：完成案件框架后、决定静态/动态路线前。技能只提供清单、就绪检查与引导，不打包第三方二进制、驱动、安装器、证书、调试符号、字典、虚拟机镜像或目标样本。工具执行产生的内容仍按章节 01 保存。

## 1. 先盘点，不先安装

先运行只读检查：

    python <技能目录>/scripts/re_toolcheck.py
    python <技能目录>/scripts/re_toolcheck.py --run-versions --json

它只查 PATH 与当前 Python 环境，不安装、不修改系统、不运行目标；版本探测只对目录内的可信程序以 6 秒超时运行 --version 等参数。结果缺项只说明“未在 PATH 发现”，特别是 GUI/驱动类不能据此断定未安装；GUI 工具使用前人工/配置确认。

需要新装时，Agent 只提出：工具名与用途、目标平台/架构/版本兼容、官方或可信分发渠道、许可证/费用、安装范围与权限、验证命令、回退方式。经用户批准后按环境准备，不从论坛附件、网盘搬运或未知压缩包安装。优先复用已有工具；同类只选最小够用集合。记录实际工具版本与参数；不要声称验证了未实际运行的版本。

## 2. 分层工具地图

| 层 | 何时需要 | 典型工具 | 产物与边界 |
|---|---|---|---|
| L0 基础 | 所有任务 | Python 3.10+（工具包仅标准库）、终端/文件/哈希、案件目录 | 原始日志、快照、ledger；不引入外部依赖 |
| L1 格式与初筛 | 任何未知文件 | file、DIE/diec、strings、rabin2、objdump/readelf/otool/dumpbin、upx -l、binwalk、YARA | 类型/节/导入/熵/字符串线索；高熵或一个特征不能直接定性 |
| L2 静态反汇编/反编译 | 需要理解控制流、数据结构、算法 | Ghidra/analyzeHeadless（开源优先）、IDA Pro（若已有授权）、radare2/rizin、Capstone/pefile/pyelftools/LIEF | 反编译是近似视图；伪代码、xref、结构恢复均需动态核对 |
| L3 调试与指令级观察 | 需真实路径、寄存器/内存/时序、静态不足 | x64dbg（Windows）、WinDbg/kd、gdb/lldb/rr；Ghidra debugger 可选 | 只在隔离副本/VM；记录断点、内存快照、模块基址、构建哈希 |
| L4 动态插桩与追踪 | API/调用参数、运行时对象、输入输出关联 | Frida、frida-trace、strace/ltrace、Procmon/ProcExp、ETW/Sysmon、WinRM 等编排通道 | 插桩会改时序/可检测性；先观察后干预，保留原始轨迹 |
| L5 内外存/网络取证 | 进程/驱动/协议/关机流量、自删文件、跨重启状态 | Sysmon Archive、MemProcFS、Volatility 3、Wireshark/tshark、VMware/受控VM、WinDbg/kd | 带外快照/页表重组/抓包需版本匹配；证据链与隔离方案同读章节03 |
| L6 语言/平台专工具 | 托管/移动/固件/特殊保护 | JADX、apktool、ILSpy cmd/dnSpy、.NET SDK、ADB、QEMU、binwalk | 先按章节05/00路由；不要对字节码或托管层硬套本地汇编流程 |
| L7 研究增强 | 常规手段无法回答且授权、样本、硬件匹配 | Unicorn/Qiling、Triton、angr、z3、HyperDbg/EPT、Intel PT、Mergen 等；IG5 属可选集成工作台 | 高门槛、强版本依赖；只作假设检验或专项，不是默认前置；重型工作台不替代 L0–L4 的基础取证 |

Python 库如 pefile、elftools、capstone、keystone、unicorn、qiling、angr、triton、lief、z3、r2pipe、frida、yara、construct、minidump 均在 assets/tool_catalog.json 中按需列示；是否可用由 re_toolcheck 检测，安装遵循上节。第三方项目可能有许可证、版本冲突、硬件依赖或维护风险，必须从官方仓库/包源核对。

## 3. 按目标的起步组合

| 目标 | 先备 | 通常足够回答 | 何时升级 | 避免的误区 |
|---|---|---|---|---|
| Windows 原生 PE/DLL | file、DIE、rabin2/dumpbin、Ghidra/IDA；动态加隔离 VM、x64dbg、Procmon、WinDbg | 导入/导出/节/资源/调用链/异常路径 | 强壳、自校验、驱动、多阶段释放器才上 Sysmon/内存快照/内核调试 | 不要一开始就追 OEP；先做基线与静态/行为初筛 |
| Linux ELF/so | readelf、objdump/nm、Ghidra、gdb、strace/ltrace | 符号/依赖/系统调用/调用约定 | 性能时序复杂时 rr/追踪/插桩 | 不要把符号缺失误判为必然加密 |
| macOS/iOS Mach-O | file、otool、nm、Ghidra/LLDB | 架构、加载命令、符号、交叉引用 | 授权设备上的动态插桩/系统框架分析 | 不假设 Linux 工具/调用约定通用 |
| .NET / Java 托管 | dotnet/ILSpy cmd/dnSpy；jadx | 类型/方法/资源/IL或字节码逻辑 | 混淆映射、动态跟踪、native 桥接 | 不要先当纯原生汇编硬逆；C#/Java 名称可能被混淆但元数据仍有结构 |
| Electron/Node/JS | Node、解包工具（asar）、IDE/DevTools、Ghidra 仅用于 native 模块 | package.json、入口、模块图、事件/IPC、配置 | 完整性/崩溃/子进程入口、native addon | 静态搜索不到不等于不存在：压缩、Unicode 转义、子进程、动态加载 |
| Android APK | unzip、aapt/aapt2、jadx、apktool；设备授权时 adb/Frida | Manifest/组件/资源/dex/smali/native 库 | 加壳/抽取/IL2CPP/反调试时专项处理 | 重打包只改一处校验、忽略多进程/服务端校验会误判成功 |
| 固件/嵌入式 | file、binwalk、binwalk 提取工具、QEMU（匹配架构）、Ghidra | 容器/文件系统/架构/初始化流程 | 专有指令集、硬件外设/启动链仿真 | 不在宿主机直接执行未知固件；不把熵高直接当加密唯一证据 |
| 私有协议/抓包 | Wireshark/tshark、授权代理或端点抓包、构造/解析脚本 | 帧边界、字段、时序、错误码、重放验证 | TLS 终止/端点证书固定时优先授权端点日志或测试环境，不做绕过 | 只抓包不从目标代码/端点核对，容易把压缩/加密/分帧猜错 |
| 未知保护/虚拟化壳 | 先 L1/L2/L3 常规；再评估 L6/L7 | 保护存在性、可见行为、是否云端核心 | HyperDbg EPT、Intel PT、符号执行/IR 去虚拟等需专项验证 | 不要因工具名“先进”就默认使用；没有预注册样本与对照时结论易过度声称 |

## 4. 来自论坛帖子的特别提示：哪些工具值得注意、哪些只是方向

- **值得列入实验台清单的工程组合（#1799，Lv1，方法借鉴而非打包）：** 宿主侧管理快照与内存解析，MemProcFS 或 Volatility 3 经页表重组而非直接切原始内存；Sysmon 的归档能力保留自删文件；宿主侧 tshark 与 DNS/HTTP 响应器捕获网络；授权时串口 WinDbg/kd 做内核层观察；MCP/脚本只作为编排通道。它适合强壳/驱动/关机流量等复杂授权实验；常规用户态问题无需全上。具体配置/驱动需自行从官方渠道准备并验证。
- **现代工具链入门提及（#995）：** Ghidra、x64dbg、Unicorn 离线仿真、Mergen 静态提升/轨迹辅助等。把 Unicorn 当隔离分析选择之一可以；某插件的部分恢复、诊断码与 undo 边界说明其不是全自动银弹。不要把具体插件版本或未复验的提速数字固化为依赖。
- **IG5 是可选集成工作台，不是轻量去混淆器（2026-12-21 对 `dsh-infinite-gen-5` v1.6.3 的静态核对）：** Windows x64 侧整合 Ghidra、内置 xdec、x64dbg、Unicorn、静态/动态取证与 Electron/进程链观测，也可作为 MCP 后端；适合桌面逆向需要专门实验台时评估。完整能力依赖官方完整便携包，GitHub 源码克隆不含全部运行时，不是可直接安装的发行物；许可为 CC-BY-NC-SA-4.0（非商业、相同方式共享）。原生后端以 Windows 为主，其他宿主与强保护/全自动恢复范围须按该版本已知限制核对。它是外部重型工具，不随本技能打包、不要求安装，不以其工具名写死本技能流程，也不默认启用其 Full-Auto 自动写补丁或动态执行。
- **研究前沿清单（#399，综述）：** EPT 影子页用于分离执行视图与读取视图、硬件处理器追踪降低时序侵入、Unicorn/Qiling 隔离重放、Triton 污点/符号执行、VTIL/LLVM-IR 提升化简。这些是调查高阶保护的方向，不是本技能默认要求；必须核对版本、授权、硬件支持，并用可证伪实验验证。
- **人机协作与证据工具（#1809/#1312/#1716 等）：** 文件哈希、小探针、原始日志、独立只读验收、回滚演练比“更神的新反编译器”更常决定成败。本包 scripts 即把这类方法做成无外部依赖的小工具，不复制论坛代码或提示词模板。

## 5. 准备与验收动作

1. 选路线前运行 re_toolcheck 保存基线（存到案件 artifacts/tools.json，注意本机路径可能含用户名，不外发）。
2. 为所需工具记录名称/版本/参数；GUI 工具人工确认路径与许可证，驱动需要隔离快照与用户批准。
3. 先用一个无害、自有/公开的已知小样本或工具自检确认工作正常；未知目标只进隔离环境。
4. 外部工具失败：读退出码/原始错误/版本/架构，不盲装重装。工具只负责产生证据，判定与报告仍按章节01。

## 6. 不随技能投放的内容

本技能不含：这些工具的安装包、可执行文件、驱动、签名证书、重打包附件、词表/越狱提示词、目标样本、真实密钥、账号 cookie、虚拟机镜像或论坛附件。若用户另有授权提供的外部资产，只在具体案件范围使用，不转存进技能目录。
