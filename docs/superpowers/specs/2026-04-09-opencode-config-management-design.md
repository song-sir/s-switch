# OpenCode 配置文件管理设计 (v0.5.1)

## 概述

扩展 S-Switch 的配置 profile 管理功能，支持 OpenCode 平台的两个配置文件：
- `opencode.json` — OpenCode 主配置（模型、provider、MCP、权限等）
- `oh-my-opencode.json` — oh-my-opencode 插件配置（per-agent/per-category 模型覆盖）

## 核心决策

| 决策 | 选择 | 理由 |
|------|------|------|
| 两文件关系 | 独立 sub-tab，各自独立 profile | 两文件生命周期不同，oh-my-opencode 是可选插件 |
| OpenCode 表单 | model + provider 快速编辑 + JSON | provider 结构复杂但常用字段（baseURL/apiKey）值得提取 |
| oh-my-opencode 表单 | 动态 agents + categories 列表 | key 不固定，支持增删改以适配未来变化 |
| 后端存储 | 复用 config_profile.rs，新增 config_type | 最小改动，三种 config_type 共享同一套 CRUD 逻辑 |

## 后端设计

### 存储结构

```
~/.s-switch/configs/
  claude_code/           # 现有，settings.json profiles
    meta.json
    default.json
  opencode/              # 新增，opencode.json profiles
    meta.json
    default.json
  opencode_oh_my/        # 新增，oh-my-opencode.json profiles
    meta.json
    default.json
```

每个目录有独立的 `meta.json`（tracking active_profile, config_file, config_path）和若干 profile `.json` 文件。

### config_type 映射

`live_config_path()` 扩展映射表：

| config_type (= platform_id 参数) | config_file | live 路径 |
|---|---|---|
| `claude_code` | `settings.json` | `~/.claude/settings.json` |
| `opencode` | `opencode.json` | `~/.config/opencode/opencode.json` |
| `opencode_oh_my` | `oh-my-opencode.json` | `~/.config/opencode/oh-my-opencode.json` |

### Rust 改动

**config_profile.rs**：
- `live_config_path()` 新增 `"opencode_oh_my"` 分支，映射到 `~/.config/opencode/oh-my-opencode.json`。OpenCode 的 `user_config_dir` 已在 platform config 中定义为 `~/.config/opencode`，但 `opencode_oh_my` 不是真正的 platform，需要从 `opencode` 平台读取 `user_config_dir`
- 解决方式：`live_config_path()` 对 `opencode_oh_my` 特殊处理，使用 `opencode` 平台的 `user_config_dir` + `oh-my-opencode.json`

**commands.rs**：
- 所有 7 个 config profile commands 已接收 `platform_id: String` 参数，前端传 `"opencode"` 或 `"opencode_oh_my"` 即可，无需新增 command

**其余后端文件不需改动。**

### oh-my-opencode 检测

进入 OpenCode Config Tab 时，前端调用 `init_config_profiles("opencode_oh_my")`。如果 `~/.config/opencode/oh-my-opencode.json` 不存在，init 会创建空 `{}` 作为 default profile。前端通过检查 init 返回的 meta 或文件是否实际存在来决定是否显示 oh-my-opencode sub-tab。

具体逻辑：
1. 前端先检测 `~/.config/opencode/oh-my-opencode.json` 是否存在（通过新增 Rust command `check_file_exists(path)` 或复用现有 init 逻辑）
2. 如果文件存在：显示 oh-my-opencode sub-tab 并 init profiles
3. 如果文件不存在：仍显示 sub-tab 但标记为 "(not installed)"，用户可以手动创建 profile

简化方案：**始终显示两个 sub-tab**，init 时如果 live 文件不存在就用空 `{}` 作为 default。这样用户也可以通过 S-Switch 创建初始配置。选择此方案。

## 前端设计

### ConfigPanel 改造

当前 `ConfigPanel` 直接渲染 `ProfileList` + `ConfigEditor`。改造为根据 platformId 分发：

```
ConfigPanel({ platformId })
  ├── platformId === "claude_code"
  │   └── ProfileList + ConfigEditor（现有，不变）
  └── platformId === "opencode"
      └── Sub-tab bar: [OpenCode Config] [oh-my-opencode]
          ├── "OpenCode Config" tab
          │   └── ProfileList(configType="opencode") + OpenCodeConfigEditor
          └── "oh-my-opencode" tab
              └── ProfileList(configType="opencode_oh_my") + OhMyOpenCodeEditor
```

Sub-tab 状态存 Zustand appStore（key: `opencodeConfigSubTab`），默认 "opencode"。

### ProfileList 复用

`ProfileList` 组件已接收 hooks 作为 props（onSelect, onCreate 等），不依赖具体 platformId。只需确保调用 hooks 时传正确的 configType（`"opencode"` 或 `"opencode_oh_my"`）。

### OpenCodeConfigEditor（新增组件）

路径：`src/components/config/OpenCodeConfigEditor.tsx`

**Props**：与 ConfigEditor 相同（profile, onSave, onApply, onDuplicate, onDelete, isSaving）

**结构**：
```
OpenCodeConfigEditor
  ├── Header（profile 名 + 状态 + Apply/Duplicate/Delete 按钮）
  ├── Model Settings 表单
  │   ├── model（text input）
  │   └── small_model（text input）
  ├── Providers 区域
  │   ├── Provider 卡片（可折叠）× N
  │   │   ├── Header: provider_id + name + model count + 折叠箭头
  │   │   ├── Connection: npm(editable) + baseURL(editable) + apiKey(editable, show/hide)
  │   │   ├── Models 列表
  │   │   │   ├── Model 卡片 × N
  │   │   │   │   ├── Model ID（editable input，修改 = 删旧key+建新key）
  │   │   │   │   ├── Name（editable input）
  │   │   │   │   ├── Context limit（editable number input）
  │   │   │   │   ├── Output limit（editable number input）
  │   │   │   │   └── Remove 按钮
  │   │   │   └── "+ Add Model" 按钮
  │   │   └── Remove Provider 按钮（在卡片 header）
  │   └── "+ Add Provider" 按钮
  ├── JSON 编辑器（opencode.json，双向同步）
  └── Save Profile 按钮
```

**Form ↔ JSON 双向同步逻辑**：

Form → JSON：
- `model` / `small_model` → 顶层字段
- provider 卡片 → `provider.{id}.name`, `provider.{id}.npm`, `provider.{id}.options.baseURL`, `provider.{id}.options.apiKey`
- models → `provider.{id}.models.{modelId}.name`, `.limit.context`, `.limit.output`
- 空字段不写入
- 修改 provider ID = 删除旧 key 对象 + 以新 key 创建（与 Model ID 修改类似）
- 非表单字段（plugin, mcp, permission 等）保持不变

JSON → Form：
- 解析 JSON，提取 `model`, `small_model`
- 遍历 `provider` 对象，为每个 provider 生成卡片数据
- 遍历每个 provider 的 `models` 对象，生成 model 行数据

**Provider/Model 增删**：
- Add Provider：弹出输入框填 provider ID，创建空 provider `{ name: "", npm: "", options: {}, models: {} }`
- Add Model：弹出输入框填 Model ID，创建空 model `{ name: "", limit: { context: 0, output: 0 } }`
- Remove：直接删除对应 JSON key
- 修改 ID（provider 或 model）：失焦时触发 rename（删旧建新）

### OhMyOpenCodeEditor（新增组件）

路径：`src/components/config/OhMyOpenCodeEditor.tsx`

**Props**：与 ConfigEditor 相同

**结构**：
```
OhMyOpenCodeEditor
  ├── Header（profile 名 + 状态 + Apply/Duplicate/Delete 按钮）
  ├── Agents 区域（可折叠）
  │   ├── 表头：Agent Name | Model
  │   ├── Agent 行 × N
  │   │   ├── name（editable input，修改 = 删旧key+建新key）
  │   │   ├── model（editable input）
  │   │   └── Remove 按钮
  │   └── "+ Add Agent" 按钮
  ├── Categories 区域（可折叠）
  │   ├── 表头：Category Name | Model
  │   ├── Category 行 × N
  │   │   ├── name（editable input，修改 = 删旧key+建新key）
  │   │   ├── model（editable input）
  │   │   └── Remove 按钮
  │   └── "+ Add Category" 按钮
  ├── JSON 编辑器（oh-my-opencode.json，双向同步）
  └── Save Profile 按钮
```

**Form ↔ JSON 双向同步**：

Form → JSON：
- agents 行 → `agents.{name}.model`
- categories 行 → `categories.{name}.model`
- `$schema` 字段保持不变
- 空 name 行不写入

JSON → Form：
- 遍历 `agents` 对象生成行数据 `[{ name, model }]`
- 遍历 `categories` 对象生成行数据 `[{ name, model }]`

### Zustand Store 扩展

`appStore.ts` 新增：
- `opencodeConfigSubTab: "opencode" | "opencode_oh_my"` — OpenCode Config Tab 内的 sub-tab 状态
- `setOpencodeConfigSubTab(tab)` — setter

### Hooks

`useConfigProfiles.ts` 无需改动 — 所有 hooks 已接收 `platformId` 参数，前端传 `"opencode"` 或 `"opencode_oh_my"` 即可。

## 数据流

### 初始化流程（进入 OpenCode Config Tab）

```
用户点击 OpenCode 平台 → PlatformPage → Config Tab
  → ConfigPanel(platformId="opencode")
    → 渲染 sub-tab bar
    → 默认 "OpenCode Config" sub-tab
      → useInitConfigProfiles("opencode") → init opencode profiles
      → useConfigProfiles("opencode") → 列出 profiles
    → 用户切换到 "oh-my-opencode" sub-tab
      → useInitConfigProfiles("opencode_oh_my") → init oh-my-opencode profiles
      → useConfigProfiles("opencode_oh_my") → 列出 profiles
```

### 保存流程

```
用户编辑表单或 JSON → 状态更新 → 点击 Save
  → useSaveConfigProfile("opencode").mutate(profileName, jsonContent)
    → Rust save_config_profile("opencode", profileName, content)
      → 写入 ~/.s-switch/configs/opencode/{profileName}.json
      → 如果是 active profile，同时写入 ~/.config/opencode/opencode.json
```

oh-my-opencode 同理，configType 为 `"opencode_oh_my"`。

### Apply 流程

```
用户点击 Apply（在 "OpenCode Config" sub-tab）
  → useApplyConfigProfile("opencode").mutate(profileName)
    → Rust apply_config_profile("opencode", profileName)
      → 自动保存当前 live opencode.json 到当前 active profile
      → 写入目标 profile 到 live opencode.json
      → 更新 meta.json
```

两个 sub-tab 的 Apply 完全独立，不联动。

## 不在本版范围

- Provider 列表下拉选择（model 字段的 autocomplete）
- oh-my-opencode 插件的自动安装/检测
- opencode.json 中 MCP、permission、plugin 等字段的表单化
- OpenCode project scope 配置管理
- Bulk "Set All" 功能（oh-my-opencode 快捷批量设置）

## 文件变更清单

### 后端（Rust）

| 文件 | 变更 |
|------|------|
| `config_profile.rs` | `live_config_path()` 新增 `opencode_oh_my` 分支 |

### 前端（TypeScript/React）

| 文件 | 变更 |
|------|------|
| `components/config/ConfigPanel.tsx` | 根据 platformId 分发：Claude Code 直接渲染现有编辑器；OpenCode 渲染 sub-tab + 对应编辑器 |
| `components/config/OpenCodeConfigEditor.tsx` | **新增**：opencode.json 编辑器（model 表单 + provider 卡片 + JSON） |
| `components/config/OhMyOpenCodeEditor.tsx` | **新增**：oh-my-opencode.json 编辑器（动态 agents/categories + JSON） |
| `stores/appStore.ts` | 新增 `opencodeConfigSubTab` 状态 |

### 不变的文件

| 文件 | 原因 |
|------|------|
| `commands.rs` | 7 个 config commands 已通用化，参数 `platform_id` 支持任意 config_type |
| `models.rs` | ConfigProfile / ConfigMeta 结构不变 |
| `useConfigProfiles.ts` | hooks 已接收 platformId 参数 |
| `lib/tauri.ts` | invoke wrappers 已通用化 |
| `ProfileList.tsx` | 组件已通过 props 抽象，不依赖具体平台 |
| `ConfigEditor.tsx` | Claude Code 专用，保持不变 |
| `ModelForm.tsx` / `ApiForm.tsx` | Claude Code 专用，保持不变 |
| `PlatformPage.tsx` | 已通过 ConfigPanel 抽象，不需改动 |
