# Platform Management (Agent Management) Design Spec

**Date**: 2026-04-03
**Feature**: v0.4.0 — 平台级 user scope 资源管理

## Overview

为每个平台（Claude Code、OpenCode）创建管理页面，让用户在 user scope 下管理资源的安装/卸载。类似 ProjectPage 管理 project scope 安装，PlatformPage 管理 user scope 安装。

## 核心需求

1. **侧边栏新增"Agents"分区**，列出所有配置中的平台（Claude Code、OpenCode）
2. **PlatformPage**：信息卡 + 资源手风琴，按平台支持的分类展示
3. **安装/卸载**：每个资源右侧显示单个安装按钮，scope 固定为 `user`
4. **已安装排序**：已安装资源排最前，组内按字母序
5. **懒加载**：折叠分类不查询安装状态，展开时按需加载

## 路由

| 路径 | 页面 |
|------|------|
| `/platforms/:platformId` | 平台管理页面（如 `/platforms/claude_code`） |

## UI 设计

### 侧边栏

在 Resources 和 Projects 之间新增 "AGENTS" 分区：

```
RESOURCES
  All / Skills / Agents / Rules / Commands

AGENTS                          ← 新增
  [CC图标] Claude Code
  [OC图标] OpenCode

PROJECTS           + Add
  my-project
  another-project
```

- 平台列表从 `usePlatforms()` hook 获取，不硬编码
- 每个平台前显示小图标（复用 PlatformIcon 的 SVG 或简化版）
- 选中状态与其他导航一致（蓝色高亮）

### PlatformInfoCard

只读信息卡，展示：
- **Platform**：平台图标 + 名称（如 Claude Code）
- **Config Directory**：用户配置目录（如 `~/.claude`），monospace 字体
- **Supported Resources**：彩色 badge 列表（Skills, Agents, Rules, Commands）

信息来自 `settings.platforms[platformId]` 配置。

### 资源手风琴

- 只展示当前平台支持的分类（由 `mappings` 决定，如 OpenCode 无 rules）
- 每个分类标题显示 "N installed / M total"
- 展开后列出所有仓库中该分类的资源
- 已安装资源排前，与未安装之间可加细分隔线
- 每个资源卡片：名称 + description + 单个安装按钮

### 安装按钮

- **已安装**：彩色（平台色背景 + 平台缩写，如橙色背景 "CC"）
- **未安装**：灰色半透明，hover 时变深
- 点击切换安装/卸载
- 与 ProjectPage 不同：只显示**当前平台**的按钮，不显示多平台图标

## 与 ProjectPage 的区别

| 维度 | ProjectPage | PlatformPage |
|------|------------|-------------|
| scope | `"project"` | `"user"` |
| 分类过滤 | 所有 4 类 | 仅平台支持的类型 |
| 安装按钮 | 多平台 PlatformIcon | 单个按钮（当前平台） |
| 信息卡 | 项目信息 + 可编辑描述 | 平台信息（只读） |
| projectRef | `[{ id, path }]` | `[]`（空数组） |
| 安装参数 | `scope: "project", projectPath, projectId` | `scope: "user"`，无 project 参数 |

## 数据流

### 安装状态查询

```
PlatformPage
  → CategorySection(category, platformId)
    → useAllInstallStatuses(resources, category, projectRef=[], enabled)
      → api.checkResourceInstalled(name, rel_path, category, [])
        → Rust: 对当前平台 × user scope 检测软链接
    → 过滤: statuses.find(s => s.platform === platformId && s.scope === "user")
```

### 安装

```
handleToggleInstall(resource)
  → if installed:
      uninstallMutation({ symlinkPath })
  → else:
      installMutation({
        resourceName, resourceRelPath, resourceIsDir,
        category, platformId, scope: "user"
      })
  → onSettled: invalidateQueries(["install-status", "install-status-batch"])
```

## 改动范围

### 新建文件

| 文件 | 说明 |
|------|------|
| `src/pages/PlatformPage.tsx` | 平台管理页面（PlatformInfoCard + 资源手风琴 + CategorySection） |

### 修改文件

| 文件 | 改动 |
|------|------|
| `src/App.tsx` | 新增路由 `/platforms/:platformId`，导入 PlatformPage |
| `src/components/layout/Sidebar.tsx` | 新增"Agents"分区，列出平台列表 |
| `src/stores/appStore.ts` | 新增 `platformExpandedCategories: Set<string>` + toggle 方法 |

### 不需要修改的文件

- **后端 Rust 代码**：现有 `check_resource_installed` / `install_resource` / `uninstall_resource` 已支持 user scope，无需改动
- **hooks**：`useInstallResource` / `useUninstallResource` / `usePlatforms` 可直接复用
- **tauri.ts**：API wrappers 已完备

## 代码复用策略

PlatformPage 内部结构参考 ProjectPage，但作为独立页面：
- `useAllInstallStatuses` 逻辑在 PlatformPage 内重新定义（传空 projectRef）
- `flattenResources`、排序、计数等 helper 函数可从 ProjectPage 提取到共享 utils，也可在 PlatformPage 内重新定义（两个页面的 helper 逻辑相同但 scope 过滤不同）
- `ProjectResourceCard` 在 PlatformPage 中不复用（因为安装按钮交互不同：单按钮 vs 多平台图标），PlatformPage 内定义自己的 `PlatformResourceCard`

## Zustand Store 变更

```typescript
// appStore.ts 新增
platformExpandedCategories: Set<string>;
togglePlatformCategory: (key: string) => void;
```

展开状态按 `${platformId}:${category}` 格式的 key 存储，避免不同平台的展开状态互相干扰。

## 边界情况

1. **平台不存在**：路由中 platformId 无效时显示 "Platform Not Found"
2. **空分类**：某分类无资源时显示 "No resources in this category."
3. **平台不支持某分类**：不显示该分类的手风琴项（由 mappings 决定）
4. **并发安装/卸载**：按钮在 mutation pending 时禁用，防止重复操作
