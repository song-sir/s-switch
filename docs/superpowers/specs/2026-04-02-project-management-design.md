# Project Management — Design Spec

日期: 2026-04-02
版本: v0.3.0

## 概述

为项目详情页实现完整的资源管理功能：添加项目描述字段，在项目页面按四分类（skills/agents/rules/commands）展示所有可用资源，支持直接安装/卸载资源到项目目录。

## 需求

1. 项目增加 Description 字段（可选，用户输入，支持后续编辑）
2. 项目页面显示 Name / Path / Description / Registered
3. 项目页面下方按四分类（Skills、Agents、Rules、Commands）展示所有可用资源
4. 已安装资源排最前，每个资源右侧显示平台图标按钮，支持安装/卸载
5. 安装 scope 固定为 project（仅操作 `<project>/.claude/skills/` 等目录）

## 数据层变更

### SQLite Schema

Migration v3:

```sql
ALTER TABLE projects ADD COLUMN description TEXT;
```

### Rust Models (`models.rs`)

`Project` struct 新增字段:

```rust
pub description: Option<String>,
```

### Rust Command (`commands.rs`)

`register_project` 命令增加 `description: Option<String>` 参数，写入返回的 Project struct。

### 前端 Types (`lib/types.ts`)

```typescript
interface Project {
  id: string;
  name: string;
  path: string;
  description?: string;  // 新增
  pinned: boolean;
  created_at?: string;
}
```

### 前端 DB (`lib/db.ts`)

- `ProjectRow` 增加 `description: string | null` 字段
- `dbInsertProject(id, name, path, description?)` — INSERT 增加 description 列
- `dbUpdateProjectDescription(id: string, description: string): Promise<void>` — 新增，UPDATE projects SET description = ? WHERE id = ?
- `dbListProjects()` 返回值自动包含 description（SELECT * 已覆盖）

### 前端 Tauri API (`lib/tauri.ts`)

`registerProject` 函数增加 `description` 参数，透传到 Rust command。

### 前端 Hooks (`hooks/useProjects.ts`)

- `useRegisterProject` mutation 参数增加 `description?: string`
- 新增 `useUpdateProjectDescription` mutation — 调用 `dbUpdateProjectDescription`，onSuccess invalidate projects query

## UI 变更

### ProjectAddDialog (`components/project/ProjectAddDialog.tsx`)

- Path 输入框下方新增 Description 字段
- 使用 `<textarea>` 组件，rows=2，placeholder="Optional project description"
- 可为空，不做必填校验
- 提交时传递 description 给 `registerProject`

### ProjectPage (`pages/ProjectPage.tsx`)

#### 项目信息卡

保持现有 Name / Path / Registered 布局，在 Path 和 Registered 之间插入 Description:

- **显示模式**: description 文本 + 右侧铅笔图标按钮（✏️ 或 SVG pencil icon）
- **空状态**: 灰色 "No description" 占位文本，铅笔按钮仍可点击
- **编辑模式**: 点击铅笔 → description 区域替换为 textarea + Save / Cancel 按钮
- **保存**: 调用 `useUpdateProjectDescription`，成功后退出编辑模式
- **取消**: 恢复原值，退出编辑模式

#### 资源手风琴

项目信息卡下方，四个分类折叠面板:

```
┌─────────────────────────────────────────────┐
│ ▼ Skills                    2 installed / 5 │  ← 展开
├─────────────────────────────────────────────┤
│ ┌─────────────────────────────────────────┐ │
│ │ brainstorming  [skill]         [C] [O]  │ │  ← 已安装，排前
│ │ Explore user intent...                  │ │
│ └─────────────────────────────────────────┘ │
│ ┌─────────────────────────────────────────┐ │
│ │ debugging      [skill]         [C] [O]  │ │  ← 已安装，排前
│ └─────────────────────────────────────────┘ │
│ ┌─────────────────────────────────────────┐ │
│ │ tdd            [skill]         [C] [O]  │ │  ← 未安装
│ └─────────────────────────────────────────┘ │
├─────────────────────────────────────────────┤
│ ▶ Agents                    1 installed / 4 │  ← 折叠
├─────────────────────────────────────────────┤
│ ▶ Rules                     2 installed / 6 │  ← 折叠
├─────────────────────────────────────────────┤
│ ▶ Commands                  0 installed / 3 │  ← 折叠
└─────────────────────────────────────────────┘
```

**分类标题栏**:
- 左侧: 展开/折叠箭头 + 分类名（使用分类对应颜色）
- 右侧: "X installed / Y total" 计数
- 点击标题栏切换展开/折叠
- 展开状态存 Zustand store（`projectExpandedCategories: Set<Category>`），独立于资源卡片的 expandedResources

**分类颜色**:
- Skills: purple (#7c3aed)
- Agents: blue (#2563eb)
- Rules: green (#16a34a)
- Commands: orange (#ea580c)

与现有 ResourceCard 的 categoryColors 保持一致。

### ProjectResourceCard (`components/project/ProjectResourceCard.tsx`)

新建组件，布局参考 ResourceCard 但增加安装操作:

**Props**:

```typescript
interface ProjectResourceCardProps {
  resource: Resource;
  projectId: string;
  projectPath: string;
  installStatuses: InstallStatus[];
  supportedPlatforms: PlatformStatus[];
  onToggleInstall: (platformId: string) => void;
  isToggling: boolean;
}
```

**布局**:
- 外层: `border border-gray-200 rounded-lg bg-white hover:shadow-sm transition-shadow`
- 内层 flex 行:
  - 左侧（flex: 1, min-width: 0）: 资源名（font-medium text-sm）+ category badge + description（text-xs text-gray-500, 单行省略）
  - 右侧（flex-shrink: 0）: PlatformIcon 按钮组，水平排列，gap-2
- 点击左侧区域 → navigate 到 ResourceDetailPage
- 点击 PlatformIcon → 触发 onToggleInstall(platformId)

**目录 Rule 展开**:
- 有 children 的资源显示展开箭头（同 ResourceCard）
- 展开状态存 Zustand store（复用 expandedResources）
- 展开后 children 每行也显示 PlatformIcon

**PlatformIcon 状态**:
- 从 installStatuses 中查找匹配的 status（platform === platformId && scope === "project" && project_id === projectId）
- active = status.installed
- 彩色 + 背景环 = 已安装，灰色 + 低透明度 = 未安装

### Zustand Store (`stores/appStore.ts`)

新增状态:

```typescript
projectExpandedCategories: Set<string>;  // 项目页面分类展开状态
toggleProjectCategory: (category: string) => void;
```

## 数据流

### 资源列表加载

```
ProjectPage mount
  → 分别调用 useResources("skill"), useResources("agent"), useResources("rule"), useResources("command") 获取四分类资源
  → 每个分类独立渲染手风琴面板
  → 对每个分类的每个资源:
      useResourceInstallStatus(name, rel_path, category, [{ id: projectId, path: projectPath }])
      → Rust check_resource_installed 检测 project scope 软链接
  → 按安装状态排序（已安装排前，组内字母序）
  → 渲染 ProjectResourceCard
```

### 安装/卸载操作

```
用户点击 PlatformIcon
  → handleToggle(platformId)
  → 查找 installStatus:
      已安装 → uninstallResource({ symlinkPath: status.symlink_path })
      未安装 → installResource({
        resourceName, resourceRelPath, resourceIsDir,
        category, platformId,
        scope: "project",
        projectPath
      })
  → onSettled: invalidateQueries(["install-status"])
  → UI 自动刷新安装状态和排序
```

### Description 编辑

```
用户点击铅笔图标
  → 进入编辑模式（local state: isEditing = true）
  → textarea 显示当前 description
  → 用户编辑后点 Save
  → dbUpdateProjectDescription(projectId, newDescription)
  → invalidateQueries(["projects"])
  → 退出编辑模式
```

## 性能考虑

- **install status 批量查询**: 当前 `check_resource_installed` 是逐资源调用。如果资源数量多（>20），考虑在 Rust 端新增批量查询 command（`check_resources_installed_batch`）。MVP 先逐个调用，后续按需优化。
- **手风琴懒加载**: 折叠状态的分类不需要立即查询 install status。可以在展开时才触发查询，减少初始加载时间。

## 文件变更清单

| 文件 | 变更类型 | 说明 |
|------|---------|------|
| `src-tauri/src/db.rs` | 修改 | 添加 migration v3 |
| `src-tauri/src/models.rs` | 修改 | Project 增加 description 字段 |
| `src-tauri/src/commands.rs` | 修改 | register_project 增加 description 参数 |
| `src/lib/types.ts` | 修改 | Project 类型增加 description |
| `src/lib/db.ts` | 修改 | dbInsertProject 加 description，新增 dbUpdateProjectDescription |
| `src/lib/tauri.ts` | 修改 | registerProject 增加 description 参数 |
| `src/hooks/useProjects.ts` | 修改 | mutation 参数加 description，新增 useUpdateProjectDescription |
| `src/stores/appStore.ts` | 修改 | 新增 projectExpandedCategories 状态 |
| `src/components/project/ProjectAddDialog.tsx` | 修改 | 新增 description textarea |
| `src/pages/ProjectPage.tsx` | 重写 | 完整项目管理页面 |
| `src/components/project/ProjectResourceCard.tsx` | 新建 | 项目资源卡片组件 |

## 不做的事

- 不在项目页面显示 user scope 安装状态
- 不修改现有 ResourceCard 组件
- 不添加批量安装/卸载功能
- 不添加拖拽排序
- 不添加搜索/过滤功能
