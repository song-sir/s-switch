# S-Switch v0.5.0 — Config Profile Management Design

## Overview

为每个平台的配置文件（如 Claude Code 的 `~/.claude/settings.json`）提供多 profile 管理能力。用户可创建多个配置 profile，但同时只能应用一个。切换 profile 时直接覆盖源配置文件（非软链接）。

**本版范围**：仅 Claude Code（`~/.claude/settings.json`），OpenCode 等平台后续版本扩展。

## Architecture

### Data Flow

```
Profile Files                    S-Switch                      Live Config
~/.s-switch/configs/        PlatformPage > Config Tab      ~/.claude/settings.json
  claude_code/              Model/API Form + JSON Editor    (Claude Code reads this)
    meta.json               ←— read/write —→
    default.json                    |
    minimal.json                    |——— apply (overwrite) ——→
    heavy.json
```

### File System Structure

```
~/.s-switch/
  config.json                     # existing S-Switch config
  skills/ agents/ rules/ commands/ # existing resources
  configs/                        # NEW: config profiles
    claude_code/                  # per-platform directory
      meta.json                   # active profile tracking
      default.json                # profile: full settings.json content
      minimal.json
      heavy-agents.json
```

### meta.json

```json
{
  "active_profile": "default",
  "config_file": "settings.json",
  "config_path": "~/.claude/settings.json"
}
```

### Profile File

每个 profile JSON 文件的内容就是完整的 `settings.json` 内容，原样保存，不做任何包装：

```json
{
  "env": {
    "ANTHROPIC_AUTH_TOKEN": "sk-ant-...",
    "ANTHROPIC_MODEL": "claude-sonnet-4-5-20250514",
    "ANTHROPIC_SMALL_FAST_MODEL": "claude-haiku-4-5-20251001"
  },
  "permissions": {
    "allow": ["Read(*)"],
    "deny": []
  }
}
```

## UI Design

### Entry Point

PlatformPage 新增 Tab 切换：**Resources**（现有资源管理）| **Config**（新配置管理）。

### Config Tab Layout

左右分栏：
- **左侧**：Profile 列表（170px 宽）
  - 活跃 profile 显示绿色边框 + 绿色圆点
  - 选中（正在编辑）的 profile 显示蓝色边框
  - 底部 "+ New" 按钮创建新 profile
- **右侧**：Config 编辑器
  - **Header**：profile 名称 + 状态（active / not active）+ 操作按钮（Apply / Duplicate / Delete）
  - **Model Settings 表单**：6 个模型字段
  - **API Settings 表单**：API key（可选字段名）+ Base URL
  - **settings.json 编辑器**：完整 JSON 内容，与表单双向同步
  - **Save Profile 按钮**

### Model Settings Form Fields

所有字段为自由文本输入，用户可填写任意模型名：

| 字段 | 映射 | 必填 |
|------|------|------|
| ANTHROPIC_MODEL | env.ANTHROPIC_MODEL | 否 |
| ANTHROPIC_SMALL_FAST_MODEL | env.ANTHROPIC_SMALL_FAST_MODEL | 否 |
| ANTHROPIC_REASONING_MODEL | env.ANTHROPIC_REASONING_MODEL | 否 |
| ANTHROPIC_DEFAULT_HAIKU_MODEL | env.ANTHROPIC_DEFAULT_HAIKU_MODEL | 否 |
| ANTHROPIC_DEFAULT_SONNET_MODEL | env.ANTHROPIC_DEFAULT_SONNET_MODEL | 否 |
| ANTHROPIC_DEFAULT_OPUS_MODEL | env.ANTHROPIC_DEFAULT_OPUS_MODEL | 否 |

### API Settings Form Fields

| 字段 | 映射 | 说明 |
|------|------|------|
| API Key | env.ANTHROPIC_AUTH_TOKEN 或 env.ANTHROPIC_API_KEY | 下拉选择字段名，默认 ANTHROPIC_AUTH_TOKEN。切换时旧 key 移除，新 key 写入 |
| ANTHROPIC_BASE_URL | env.ANTHROPIC_BASE_URL | 可选，留空使用默认 |

API Key 输入框带 Show/Hide 切换，默认隐藏。

### Form ↔ JSON 双向同步

- **Form → JSON**：表单字段修改时，实时更新 JSON 编辑器中对应的 `env.*` 字段
- **JSON → Form**：在 JSON 编辑器中修改 `env.ANTHROPIC_*` 字段时，对应表单字段同步更新
- **空字段处理**：optional 字段留空时，不写入 env（JSON 中不出现该 key）
- **非表单字段**：`permissions`、自定义 `env` 变量等，用户直接在 JSON 编辑器中编辑
- JSON 编辑器显示的是**完整** settings.json 内容，不是"其他设置"的子集

## Core Flows

### First-time Detection（首次检测）

进入平台 Config Tab 时：

1. 检查 `~/.s-switch/configs/claude_code/` 目录是否存在
2. 如不存在，创建目录
3. 检查 `meta.json` 是否存在
4. 如不存在：
   - 检查 `~/.claude/settings.json` 是否存在
   - **存在** → 读取内容，保存为 `default.json`，创建 `meta.json`（active_profile: "default"）
   - **不存在** → 创建 `default.json`（内容为 `{}`），创建 `meta.json`

### Profile Switch（切换 profile）

用户点击某个 profile 的 "Apply" 按钮：

1. 读取当前 `~/.claude/settings.json` 的内容
2. 将内容保存到 `~/.s-switch/configs/claude_code/{current_active_profile}.json`（自动保存当前 profile）
3. 读取目标 profile 文件内容
4. 将内容写入 `~/.claude/settings.json`（覆盖）
5. 更新 `meta.json` 中的 `active_profile`

### Save Profile（保存 profile）

用户点击 "Save Profile"：

1. 从 JSON 编辑器获取完整 JSON 内容（已包含表单修改）
2. 验证 JSON 格式是否合法
3. 写入 `~/.s-switch/configs/claude_code/{profile_name}.json`
4. 如果是当前活跃 profile，同时写入 `~/.claude/settings.json`

### Create Profile（新建 profile）

1. 弹出输入框，填写 profile 名称
2. 名称规则：仅允许字母、数字、连字符、下划线，用作文件名（`{name}.json`）
3. 创建空 profile 文件（内容为 `{}`）
4. 自动选中该 profile 进入编辑

### Duplicate Profile（复制 profile）

1. 读取当前 profile 内容
2. 弹出输入框，填写新名称（默认 `{original}-copy`）
3. 保存为新 profile 文件

### Delete Profile

1. 不允许删除当前活跃 profile（Apply 状态的 profile 无法删除）
2. 确认弹窗
3. 删除 profile 文件
4. 如果删除的是当前选中编辑的 profile，自动切回活跃 profile

## Backend (Rust)

### 新增 Tauri Commands

| Command | 参数 | 返回 | 说明 |
|---------|------|------|------|
| `list_config_profiles` | platform_id: String | Vec\<ConfigProfile\> | 列出指定平台的所有 profile |
| `get_config_profile` | platform_id, profile_name | ConfigProfile | 获取 profile 内容 |
| `save_config_profile` | platform_id, profile_name, content: String | () | 保存 profile（JSON string） |
| `delete_config_profile` | platform_id, profile_name | () | 删除 profile |
| `apply_config_profile` | platform_id, profile_name | () | 切换到指定 profile（自动保存当前 + 覆盖源文件） |
| `get_config_meta` | platform_id | ConfigMeta | 获取 meta（active profile 等） |
| `init_config_profiles` | platform_id | ConfigMeta | 首次检测 + 初始化 |

### 新增数据结构

```rust
pub struct ConfigProfile {
    pub name: String,          // profile 名称（即文件名去掉 .json）
    pub is_active: bool,       // 是否为当前活跃 profile
    pub content: String,       // JSON 内容字符串
    pub modified_at: u64,      // 文件修改时间戳
}

pub struct ConfigMeta {
    pub active_profile: String,
    pub config_file: String,    // "settings.json"
    pub config_path: String,    // "~/.claude/settings.json"
}
```

### 新增文件

| 文件 | 职责 |
|------|------|
| `src-tauri/src/config_profile.rs` | Config profile 文件读写、meta 管理、profile 切换逻辑 |

commands 直接在 `commands.rs` 中新增（保持现有单文件架构）。

## Frontend

### 新增/修改文件

| 文件 | 说明 |
|------|------|
| `src/pages/PlatformPage.tsx` | 新增 Tab 切换（Resources / Config），Config tab 渲染 ConfigPanel |
| `src/components/config/ConfigPanel.tsx` | Config Tab 主组件，左侧 profile 列表 + 右侧编辑器 |
| `src/components/config/ProfileList.tsx` | Profile 列表组件 |
| `src/components/config/ConfigEditor.tsx` | 右侧编辑区：header + form + JSON editor + save |
| `src/components/config/ModelForm.tsx` | Model Settings 表单（6 个字段） |
| `src/components/config/ApiForm.tsx` | API Settings 表单（key selector + value + base url） |
| `src/components/config/JsonEditor.tsx` | JSON 编辑器组件（textarea 或 contenteditable，支持语法高亮可选） |
| `src/hooks/useConfigProfiles.ts` | TanStack Query hooks（list, get, save, delete, apply, init） |
| `src/lib/tauri.ts` | 新增 config profile 相关 invoke wrappers |
| `src/stores/appStore.ts` | 新增 `platformActiveTab: Record<string, 'resources' \| 'config'>` 保持 tab 状态 |

### State Management

- **Tab 状态**：Zustand（`platformActiveTab`），各平台独立记忆
- **Profile 列表 + 内容**：TanStack Query，key 为 `["config-profiles", platformId]` 和 `["config-profile", platformId, profileName]`
- **编辑中的 JSON**：组件本地 state（`useState`），Save 时提交
- **Form ↔ JSON 同步**：组件内通过 `useEffect` 或 controlled state 实现双向绑定

### JSON Editor 实现

MVP 使用 `<textarea>` + 手动 JSON.parse/JSON.stringify 实现：
- 显示格式化的 JSON（2 空格缩进）
- 输入时实时校验，无效 JSON 显示红色边框 + 错误提示
- 暂不做语法高亮（后续可替换为 CodeMirror / Monaco）

## Error Handling

| 场景 | 处理 |
|------|------|
| settings.json 不存在 | 首次初始化时创建 default profile 为 `{}` |
| Profile JSON 格式错误 | Save 时校验，提示用户修复后重试 |
| 目标目录不存在 | 自动创建 `~/.s-switch/configs/claude_code/` |
| 删除活跃 profile | 禁止操作，按钮置灰 + tooltip 提示 |
| 文件写入失败 | 显示错误 toast，不更新 UI 状态 |
| Apply 时源文件被锁 | Rust 层 IO error → 前端显示具体错误信息 |

## Security

- API Key 输入框默认 `type="password"`，需用户主动点击 Show 才可见
- Profile 文件存储在用户本地文件系统（`~/.s-switch/configs/`），不涉及网络传输
- 不对 API Key 做加密存储（与 Claude Code 自身 settings.json 保持一致的安全级别）
