# Changelog

## 1.7.0 — 2026-12-18

- 为 1214 写的新载荷。

## 1.6.1 — 2026-12-13

- 兼容范围扩展到 DSH `0.3.0-rc.1`：`dsh.compatibility.runtime` 由 `>=0.1.1-rc.1 <0.3.0` 改为 `>=0.1.1-rc.1 <0.4.0`。
- 代码零改动：宿主 `ctx.systemPrompt.section({ name, order, text })`、四个注入服务与客户端 `conversation.input.dock` 槽位在 rc.1 均保持原签名。
- 验证：rc.1 启动、注入段与状态条正常；rc5 行为不变。

## 1.6.0 — 2026-12-01

- 基线版本（详见仓库历史）。
