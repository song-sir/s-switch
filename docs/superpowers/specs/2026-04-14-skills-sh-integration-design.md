# Skills.sh Integration Design Spec

**Date**: 2026-04-14
**Version**: v0.8.0
**Status**: Draft

## 概述

支持从 skills.sh 生态获取 skills 并统一到 S-Switch 管理。通过 GitHub API 直接下载 skill 目录到 `~/.s-switch/skills/`，不依赖 `npx skills` CLI，避免软链接冲突。

## 背景

skills.sh（由 Vercel Labs 维护）是一个开放的 agent skills 生态系统。用户通过 `npx skills add` 安装 skills，但默认安装到 `~/.agents/skills/` 或 `~/.claude/skills/`，不受 S-Switch 管理。本功能让用户在 S-Switch 中直接添加 skills.sh 的 skills，统一管理安装/卸载。

## 用户交互流程

### 入口

Skills 资源列表页（`/resources/skills`）Header 区域新增 "Add from skills.sh" 按钮。仅当 `category === "skills"` 或 `category === "all"` 时显示。

### 对话框（SkillAddDialog）

三步交互流程：

**Step 1 — 输入来源**：
- 输入框支持两种格式：
  - `owner/repo`（GitHub 简写，如 `vercel-labs/skills`）
  - `https://skills.sh/owner/repo/skill`（skills.sh URL）
- 点击 "Fetch Skills" 按钮触发扫描

**Step 2 — 选择 skills**：
- 列出仓库 `skills/` 目录下的所有 skills（名称 + description）
- 支持多选（checkbox）
- 已存在于本地的 skill 显示 "already exists" 警告标记，用户可选择覆盖
- 如果输入的 skills.sh URL 包含具体 skill 名，自动勾选该 skill
- 底部显示 "Add N Skills" 按钮

**Step 3 — 下载**：
- 进度条显示当前下载进度（当前/总数）
- 完成后关闭对话框，Toast 通知结果
- 刷新资源列表

### 状态机

```
idle → fetching → selecting → downloading → done
       ↓ error     ↓ cancel     ↓ error
       idle        idle         done (partial)
```

## 后端设计

### 新增模块

`src-tauri/src/github.rs` — GitHub API 交互模块。

### 新增 Tauri Commands（3 个）

| Command | 参数 | 返回 | 说明 |
|---------|------|------|------|
| `fetch_repo_skills` | `source: String` | `Vec<SkillEntry>` | 解析输入 → 调用 GitHub Contents API 扫描 `skills/` 目录 → 读取每个 skill 的 SKILL.md frontmatter → 返回 skill 列表 |
| `download_skills` | `source: String, skills: Vec<String>` | `Vec<DownloadResult>` | 逐个下载选中的 skill 目录内容到 `~/.s-switch/skills/` |
| `check_skills_exist` | `names: Vec<String>` | `Vec<String>` | 返回已存在于本地 `~/.s-switch/skills/` 的 skill 名列表 |

### 数据结构

```rust
#[derive(Serialize, Deserialize)]
pub struct SkillEntry {
    pub name: String,
    pub description: String,
}

#[derive(Serialize, Deserialize)]
pub struct DownloadResult {
    pub name: String,
    pub success: bool,
    pub error: Option<String>,
}
```

### 输入解析规则

| 输入格式 | 解析结果 |
|----------|----------|
| `owner/repo` | owner, repo, skill=None |
| `https://skills.sh/owner/repo/skill` | owner, repo, skill=Some("skill") |
| `https://github.com/owner/repo` | owner, repo, skill=None |

解析函数 `parse_skill_source(source: &str) -> Result<(String, String, Option<String>)>`。

### GitHub API 调用流程

**fetch_repo_skills**：

```
1. parse_skill_source(source) → (owner, repo, pre_selected_skill)
2. GET https://api.github.com/repos/{owner}/{repo}/contents/skills
   → 获取 skills/ 目录下的所有子目录
3. 对每个子目录:
   GET https://api.github.com/repos/{owner}/{repo}/contents/skills/{name}/SKILL.md
   → Base64 解码内容 → 解析 YAML frontmatter 提取 description
4. 返回 Vec<SkillEntry>
```

**download_skills**：

```
1. parse_skill_source(source) → (owner, repo, _)
2. 对每个 skill:
   a. GET https://api.github.com/repos/{owner}/{repo}/contents/skills/{name}
      → 递归获取目录内所有文件
   b. 对每个文件:
      GET 文件的 download_url → 写入 ~/.s-switch/skills/{name}/{path}
   c. 发送 Tauri event "skill-download-progress" 报告进度
3. 返回 Vec<DownloadResult>
```

### HTTP 依赖

新增 `reqwest` crate（with `json` + `rustls-tls` features）用于 HTTP 请求。GitHub API 要求 `User-Agent` header，使用 `S-Switch/0.8.0`。

### 速率限制

GitHub 未认证 API 限制 60 次/小时。扫描一个仓库约需 1 + N 次请求（N = skill 数量），下载每个 skill 约需 1 + M 次请求（M = 文件数量）。对于典型使用场景（一次添加几个 skills）足够。遇到 403 返回明确错误信息。

## 前端设计

### 新增文件

- `src/components/resource/SkillAddDialog.tsx` — 对话框组件

### 修改文件

| 文件 | 修改说明 |
|------|----------|
| `src/pages/ResourcesPage.tsx` | Header 添加 "Add from skills.sh" 按钮（仅 skills/all 分类显示） |
| `src/lib/tauri.ts` | 新增 `fetchRepoSkills`、`downloadSkills`、`checkSkillsExist` API wrapper |
| `src/lib/types.ts` | 新增 `SkillEntry`、`DownloadResult` TypeScript 类型 |

### SkillAddDialog 组件

独立组件，不修改现有 ImportDialog。职责分离：ImportDialog 负责本地文件导入，SkillAddDialog 负责远程获取。

**Props**：

```typescript
interface SkillAddDialogProps {
  isOpen: boolean;
  onClose: () => void;
}
```

**内部状态**：
- `source: string` — 用户输入
- `phase: 'idle' | 'fetching' | 'selecting' | 'downloading' | 'done'`
- `skills: SkillEntry[]` — 扫描到的 skills
- `selected: Set<string>` — 用户选中的 skill 名
- `existingSkills: Set<string>` — 已存在于本地的 skill 名
- `preSelectedSkill: string | null` — 从 URL 解析出的预选 skill
- `progress: { current: number, total: number, name: string }` — 下载进度
- `error: string | null` — 错误信息

**下载进度**：通过 Tauri event `skill-download-progress` 监听，与 clone 进度条复用相同的 `listen` 模式。

## 错误处理

| 场景 | 处理方式 |
|------|----------|
| 仓库不存在 / 404 | "Repository not found. Check the owner/repo format." |
| 仓库无 `skills/` 目录 | "No skills directory found in this repository." |
| GitHub API 速率限制 (403) | "GitHub API rate limit reached. Please try again later." |
| 网络错误 | "Network error. Please check your connection." |
| Skill 目录无 SKILL.md | 跳过该 skill，不在列表中显示 |
| 同名 skill 已存在 | 列表中标记 "already exists"，用户可选择覆盖（下载时覆盖写入） |
| 部分下载失败 | 成功的保留，失败的在 Toast 中列出原因 |

## 范围边界

本版**不支持**：
- GitHub token 认证（后续可在 Settings 页扩展）
- 非 GitHub 仓库（skills.sh 生态全在 GitHub）
- Skill 更新检测（用户手动重新添加即覆盖）
- 非标准目录结构扫描（只扫描 `skills/` 目录下的子目录）

## 与现有系统的集成

- 下载到 `~/.s-switch/skills/` 后，现有 `scanner.rs` 的 `scan_skills()` 自动识别（已有逻辑：扫描 `skills/` 目录下含 `SKILL.md` 的子目录）
- 安装/卸载复用现有 `install_resource`/`uninstall_resource` 流程
- 无需修改 SQLite 或安装状态检测逻辑
