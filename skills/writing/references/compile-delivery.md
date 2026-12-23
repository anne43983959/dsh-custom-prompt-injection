# 章源编译与交付

> **一条铁律**：`chapters/chNN.md` 是源码；全文（`exports/merged.md`）和 docx 是**编译产物**。永远不直接编辑全文；要改内容，改章源，再编译。

## 1. 目录

```
<project>/
  chapters/ch01.md ...   源码（唯一可编辑）
  exports/
    merged.md            编译产物（只读）
    build-manifest.json  本次编译的章哈希/字数/时间
    <title>.docx         交付物（从 merged.md 生成）
  backups/               编译前/大修前的快照
```

## 2. 编译命令

```powershell
$SKILL = Join-Path $env:DSH_HOME 'skills/writing'
node "$SKILL/scripts/merge.mjs" <project> --title "书名" --force
```

产出：

- `exports/merged.md`：标题、目录、章正文；开头有 `<!-- BUILD ARTIFACT ... -->` 标记。
- `exports/build-manifest.json`：每章文件名、sha256、汉字数、总汉字、生成时间、输出文件哈希。

**编译不是“合并文件”**：它记录“这一版全文由哪一版章源生成”。没有 manifest 的全文视为不可追溯。

## 3. 漂移检查（交付前必跑）

```powershell
node "$SKILL/scripts/merge.mjs" <project> --check
```

- 章源哈希与 manifest 一致、全文哈希与 manifest 一致 → `OK`。
- 章源变了、没重编译 → `STALE_SOURCE`，列出变化的章；重编译。
- 全文被手改 → `STALE_OUTPUT`；**丢弃全文改动**，从章源重编译（或先 diff 找出改动，再回填到章源，但不要保留全文改动）。
- manifest 缺失 → `NO_MANIFEST`；先编译一次。

## 4. 生成 docx

1. 先编译出 `merged.md`，并确认 `--check` 通过。
2. 用 `office_write_docx` 或 `office_edit_docx` 从 `merged.md` 生成 docx；字体、行距、首行缩进、对话颜色按 `00-brief.md`。
3. 回读 docx：抽查首章、末章、目录、字数、表格/图；确认与 `merged.md` 一致。
4. docx 文件放在 `exports/`，文件名用干净的项目名；不要用“最终版2”这类名字。

## 5. 用户改了全文或 docx

| 情况 | 处理 |
|---|---|
| 用户直接改 `merged.md` | 先 `--check` 看差异；把改动**逐条回填到章源**；重编译；不要保留全文改动 |
| 用户直接改 docx | 问清“以 docx 为准还是以章源为准”；若以 docx 为准，标注为例外，并把 docx 改动回填章源；否则重生成 docx |
| 用户只改一章 | 改 `chapters/chNN.md`，重编译，重生成 docx |
| 用户要“只交付全文，不要章” | 仍保留章源；交付全文+manifest；下次改仍从章源 |

**禁止**：在 `merged.md` 上开阅读窗、做搜索替换、手工调章节顺序。这些操作全部回到章源。

## 6. 版本与回滚

- 每次大修前：`backups/<title>-<stamp>/` 复制 `chapters/`。
- 每次交付：保留 `exports/merged.md`、`build-manifest.json`、docx；不要覆盖上一版交付物，用日期后缀。
- 回滚：章源回滚到备份 → 重编译 → 重生成 docx；不要用旧全文覆盖新章源。

## 7. 失效模式

| 症状 | 真因 | 处置 |
|---|---|---|
| 全文与章源不一致 | 手改全文/忘编译 | `--check`；重编译 |
| 目录缺章/顺序错 | 章文件名不按两位数字 | `ch01.md`…；编译按文件名排序 |
| docx 与 md 不一致 | 手改 docx | 以 md 为准重生成 |
| 改完一章全文没变 | 改的是全文不是章源 | 改章源，重编译 |
| 交付后用户改 docx，下一版丢失 | 没有回填 | 建立“docx 改动回填章源”流程 |

## 8. 交付清单

- [ ] `merge.mjs --check` 返回 OK。
- [ ] `wordcount.mjs` 总量符合 brief 目标/软上限，章下限达标。
- [ ] `check-text.mjs` 无重复段/引号错误；报告措辞告警已逐条判断。
- [ ] docx 已从最新 `merged.md` 生成并回读。
- [ ] 交付说明写清：章源路径、全文路径、manifest、docx、总字数、章字数表、待确认清单。
