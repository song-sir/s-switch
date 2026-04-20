
核心规则：必须中文输出

**头脑风暴**
现在要做一个应用可以管理 claude code 、opencode 这些智能体 agent 的 skills 、common 、agents、rules，该应用可以在 macOS 和 windows 上运行
- skills 、common 、agents、rules 在一个目录下统一管理，目录默认为：~/.s-switch/ 可以设置指定其他目录
- 通过软连接的方式将 skills 、common 、agents、rules 关联到智能体 agent（软连接不一定是文件，也可以是目录，例如：skills 的存放是否是 skills/security-review/SKILL.md，这样就需要将 security-review 这个目录管理到 用户级别或者项目级别）
1）用户级别：所有的项目都可以使用
例如：可以在 ~/.claude/agents/ 目录下创建软连接 security-reviewer.md 指向 ~/.s-switch/agents/security-reviewer.md，这样所有的项目都可以使用这个 agents
2）项目级别：当前项目可以使用
例如：
项目目录：~/Downloads/workspace/Python/usong-server
可以在：~/Downloads/workspace/Python/usong-server/.claude/agents 目录下创建软连接 security-reviewer.md 指向 ~/.s-switch/agents/security-reviewer.md，这样该项目可以使用这个 agents

可以看看 github 有没有什么优秀的开源项目可以参考，我觉的 cc-switch：https://github.com/farion1231/cc-switch 这个 github 项目就不错，可以参考
最后将输出内容保存到当前目录下，markdown 格式

**这些是后面计划要实现的功能，可以考虑进去**
1. 可以查看指定智能体 agent 都有哪些 skills 、common 、agents、rules
2. 可以查看置顶项目都有哪些 skills 、common 、agents、rules
3. MCP Server 管理
4. 把 Codex 和 Gemini 智能体 agent 纳入管理

./PRD.md 是根据上面的需求生成的一份产品需求文档


1. skills 名字下面有一行字可以显示 SKILLS.md 文件中的 description 内容，如果一行显示全，就不全显示，当鼠标放在上面的时候可以显示全部 description 内容
2. agents 也是名字下面有一行字可以显示 description 内容
3. 不是 common 是 commands ，这个可以记录到项目的 CLAUDE.md 中，后面新的任务和新功能的实现就不会误解

1. 从运行结果来看，并没有显示为单行截断文本，鼠标悬停显示完整内容

1. 有什么方法可以让你看到实际的运行效果吗？还是不符合要求，这次请用心修复这个问题

1. 现在是如何获取 description 内容的，是 skills 、commands 、agents、rules 都会获取 description 内容吗？

1. rules 可以是文件或目录，如果是文件就正常显示；如果是目录可以展开显示目录下的规则文件

1. rules 如果是目录没有 description 内容，目录下面的规则文件显示文件名和 description 内容，还有显示目录下的规则文件的方式可以优化一下

1. 不显示 skills/{name} 、 agents/{name} 、 agents/{name} 、 rules/{name} 这些内容

- 将 CLAUDE.md 文件内容与当前已经完成的任务和功能总结一下，保存到 CLAUDE.md 文件中，重要：方便下次开启新的会话能够快速掌握当前项目情况和开发进度
- 总结失败的经验记录到 CLAUDE.md ，防止下次在犯同样的错误

1. opencode 用户目录在 ~/.config/opencode 不是 ~/.opencode
2. 新增加的 project 应用重启后就没了
3. skills 、 agents 、 command 、 rules 增加详情，点击详情：显示 YAML frontmatter 内容，下面可以选择将该 skills 、 agents 、 command 、 rules 安装到哪个 智能体 agent 或者 哪个 项目
4. 安装或卸载 skills 、 agents 、 command 、 rules 可以参考 cc-switch：https://github.com/farion1231/cc-switch 的方式，点击对应 智能体 agent 图标，图标亮了就说明已经安装，再点击图标变暗就表示卸载
5. 有时会使用 claude code 打开项目，有时会使用 opencode 打开项目所以，项目下会有 .claude 和 .opencode 目录，在给项目级别配置 skills 、 agents 、 command 、 rules 是还需要选择使用哪个智能体 agent

1. 这样：
用户级别
资源名称              claude code图标  opencode图标
项目级别
a-project            claude code图标  opencode图标
b-project            claude code图标  opencode图标

claude code 和 opencode 不要显示，还有图标可以使用 cc-switch 那种图标，当前这个图标不好看
不显示用户级别，可以这样显示
claude code图标  opencode图标       # 这就表示用户级别了
项目级别
a-project            claude code图标  opencode图标
b-project            claude code图标  opencode图标

问题一：opencode 的目录是 ~/.config/opencode 不是 ~/.opencode，没有完成
问题二：commands 点击进入详情没有 claude code图标  opencode图标
问题三：skills  点击进入详情没有 opencode，还有就是高亮和置灰不明显，而且点击后是正常可以安装，但是再次点击没有卸载
问题四：agents 也有高亮和置灰不明显，而且点击后是正常可以安装，但是再次点击没有卸载

icons 在 ./src/icons/extrancted/ 目录下
问题一：使用对应的 icon 图标，而且安装成功后高亮，卸载后置灰，可以参考 cc-switch 
问题二：点击图标可以安装，但是再次点击卸载失败
这次请用心修复问题

问题一：如何检测是否安装的？

现在有下面的问题：
1. 图标灰色半透明（未安装），点击图标可以在对应目录下看到软连接成功但是未显示原色图标 + 平台色背景（安装）
2. 再次点击没有卸载（删除软连接）

- 总结一下为什么我提问了3次在第3次才完成修复？将总结的经验保存到 CLAUDE.md 文件中，防止下次在犯同样的错误

安装：创建软连接，卸载：删除软连接
1. rules 支持目录或文件，所以在安装 rules 时可以安装目录也可以安装单个文件，安装目录时检查目录下的规则文件是否已经安装了，如果安装了应该先卸载再安装目录
2. rules 修复图标灰色半透明（未安装）点击图标可以在对应目录下看到软连接成功但是未显示原色图标 + 平台色背景（安装）和再次点击没有卸载（删除软连接）问题

1. 在 rules 中展开目录点击规则文件返回 “Resource not found.” 单个规则文件也支持安装和卸载

1. 有一个不好的体验，在 rules 中展开目录点击规则文件然后在返回的时候目录折叠了，返回的时候应该还是原来的样子，目前 agents 也有这个问题，就是点击进入详情后再返回回到行首了

1. 问题：从详情返回列表页，应该回到原来的位置，现在还是回到顶部了，skills 、 agents 、 command 、 rules 都是这样的

- 代码编写完成后一定要测试，看看实际运行效果是否符合需求
- 清理冗余的代码

import 修改需求（一定要先检查当前的逻辑，确定已经掌握）
1. skills 导入目录、agents 和 commands 导入文件、rules 导入目录或文件
2. 在 ALL 页面点击 Import 可以选择导入那种资源，但是切换到某个资源页面后可以点击 Import 只导入当前资源
3. 支持可以一次导入多个目录或文件
refresh 增加动画效果，点击 refresh 应该有刷新的动画效果，这个用户就知道是在刷新或者加载，不然用户可能以为卡住了


现在开始实现当初的计划：智能体 agent 管理（Claude Code 和 OpenCode）
1. 管理智能体 agent 的 skills 、common 、agents、rules，例如展开 skills 列出所有可用的 skills 已安装的在最前面
2. 可以安装和卸载资源
3. 可以参考“项目管理”的实现

现在开始实现当初的计划：项目管理
1. add 项目增加一个 Project Description（项目描述），这个是由用户输入的，可以为空
2. 在 NAME 、PATH 、REGISTERED 下面显示 DESCRIPTION
3. 下面是管理项目的 skills 、common 、agents、rules，例如展开 skills 列出所有可用的 skills 已安装的在最前面
4. 可以安装和卸载资源

项目管理问题：
1. 图标灰色半透明（未安装），点击图标可以在对应目录下看到软连接成功但是未显示原色图标 + 平台色背景（安装）
2. 再次点击没有卸载（删除软连接）
3. 例如：在 skills 中将该项目安装到项目后，在项目管理中未显示原色图标 + 平台色背景（安装），command 、agents、rules 也有同样的问题

- 可以在浏览器中展示 mockup 和布局

1. 新增加配置智能体 agent 配置文件管理，可以管理多个配置文件，但是只能应用一个配置文件，配置文件不是软连接而是覆盖源文件
claude code 配置文件：~/.claude/settings.json
opencode 配置文件：~/.config/opencode/opencode.json
2. 第一次检查智能体 agent 是否已经有配置文件，如果与加载配置文件内容并保存这个配置文件命名为 default
3. 模型配置表单的方式配置，其他配置用户可以自定义

问题：用 npm run tauri dev 启动测试，点击 Claude Code 或者 OpenCode 都会直接显示一片空白（可以查看当前项目下的 1.png 文件）

现在开始实现 opencode 的配置文件管理：
1. opencode 的模型和API配置和claude code有所不同，这个你可以查询opencode官方文档了解
2. 如果 opencode 安装了 oh-my-opencode，在 /Users/user/.config/opencode/ 目录下会有 oh-my-opencode.json 配置文件，这个配置文件也要管理

问题：/Users/user/.config/opencode/opencde.json 文件存在，但 opencode config 中 defautl 没有加载到

问题：
1）oh-my-opencode 更名为 oh-my-openagent ，配置文件也从 oh-my-opencode.json 更改为 oh-my-openagent.json
2）用户直接修改 ~/.config/opencode/opencode.json ，但是修改后的内容没有同步到正在应用到配置中，同时检查 claude code 和 oh-my-openagent 是否也有这个问题

问题：
1）在 setting 中修改 Resource Repository Path 路径后，再次使用 npm run tauri dev 启动 Resource Repository Path 路径还是 ~/.s-switch
2）智能体 agent 配置管理中，点击 save profile 可以给点反馈，例如保存成功或者保存失败，如果保存失败要附带原因
3）资源里的 refresh 按钮在点击后，也给点反馈，例如刷新成功或者刷新失败，如果刷新失败要附带原因

1. 刷新成功或者保存成功提示词后面都会有 “\u00d7”
2. skills 、commands 、agents 、rules 资源在点击查看资源详情的布局进行修改，现在是 FRONTMATTER + 安装管理，修改为 安装管理 + 资源内容，如果资源是 skills 显示 SKILL.md 文件内容，如果 rules 是目录不需要显示资源内容，资源内容支持修改

1. 在 rules 中增加一个全局 rules 文件 SONG.md ，可以将全局 rules 文件安装到 claude code 和 opencode，claude code 对应的是 ~/.claude/CLAUDE.md ，opencode 对应的是 ~/.config/opencode/AGENTS.md

1. SONG.md 全局文件在 rules 中显示在顶部，而且 SONG.md 不支持项目级别，只支持安装到 claude code 的 ~/.claude/CLAUDE.md 和 opencode 的 ~/.config/opencode/AGENTS.md
2. 其他规则支持用户级和项目级，而且 opencode 也支持 rules

1. SONG.md 全局文件加 Global 标志

- 总结 CLAUDE.md 时，没有采取的决策和方案可以保存 docs/old_memory/ 目录下，保留引用方便按需加载；暂时没有实现的方案和需求可以先保存在 docs/plan/ 目录下，保留引用方便按需加载

1）增加 git 仓库管理：可以从 github 克隆开源项目扩展 skills 、commands 、agents 、rules 资源，例如：从 github 克隆项目后，仓库中的 skills 、commands 、agents 、rules 资源使用现在对应资源管理的方式进行管理
2）github 克隆得到资源在原来的 skills 、commands 、agents 、rules 中可以管理，但是要标记资源来自哪个 git 仓库

你觉的将 git 仓库放在 RESOURCES 导航下好，还是单独在搞一个 Git Repos 导航好，可以基于用户易于管理和技术实现的角度考虑

 1. 删除仓库是提示用户已安装的软连接会自动卸载；
 2. 不显示本地修改状态
 3. 支持切换分支
 4. 信息卡增加一个本地路径（PATH）
 5. git 仓库的资源支持用户级和项目级安装，所以和 Project 中的管理方式是不同的，应该和 RESOURCES 中的资源管理方式一直

问题：
1. add git 仓库后都会有 Repository not found 
2. 克隆仓库时，能像在命令行执行 git clone 后一样显示克隆进度
3. 仓库页面的资源可以展开和收缩
4. 点击 GitHub 没有打开浏览器跳转到 github 仓库
5. 删除仓库时没有提示自动卸载软链接
6. 设计规范中有些内容没有实现，可以对照设计规范看看实现计划的缺少了哪些然后更新实现计划，然后实现

1. 刚刚修复完成后，原来 git repos 中有的一个仓库现在点击后显示白板

问题：
1. Last Sync 没有显示同步时间
2. Path 单独显示一行
3. 点击 资源显示 Resource not found. ；git 仓库中 skills 、commands 、agents 、rules 资源应该和 RESOURCES 中 skills 、commands 、agents 、rules 资源管理方式是一样的，可以安装到项目级和用户级

问题：
1. Last Sync 还是没有显示时间，这是第二次修复这个问题了
2. git repos 中 agents 条目中 description 没有正确显示
3. 删除仓库时没有提示自动卸载软链接，这是第二次修复这个问题了
4. URL 为什么要省略显示，如果一行显示不全可以省略显示然后鼠标放在上面可以显示全部内容

1. git repos 中 agents 条目中 description 没有正确显示，可以查看当前项目下 1.png 文件中红框标记到地方
2. 删除仓库时没有提示自动卸载软链接
3. URL 为什么显示两行还没超过一行呢，可以查看当前项目下的 2.png

1. Last Sync 是拉取仓库的最后时间

1. 点击 RESOURCES 或 PROJECTS 中的对象应该像点击 AGENTS 中的对象一样

1. git repos 中的资源条目中 右侧 不需要安装按钮 和 RESOURCES 中资源保持一致，可以查看当前项目下的 3.png
2. PROJECTS 没有删除项目的逻辑，这次的删除不是将项目从磁盘中删除而是删除对项目的管理并卸载所有的软链接

1. 左下角的 Settings 前面应该显示 齿轮，可以查看当前项目下的 4.png

1. git repos 不一定非从远程 github 仓库，也可以使用本地 git 仓库

1. 支持添加 skills 的功能，例如从 skills.sh 浏览到想要安装到 skills 需要运行 npx skills add https://github.com/vercel-labs/skills --skill find-skills 这样的命令进行添加，但 skills 会被添加在 ~/.agents/skills/ 目录下不被该应用管理，所以需要实现一个支持添加 skills 的功能，统一在当前应用的 skills 资源中管理

1. 现在实现系统托盘功能，可以在 settings 中开启或关闭“关闭时最小化到托盘”，点击托盘中的应用图标显示“打开主界面”、“Claude Code 快捷选择配置文件”、“OpenCode 快捷选择配置文件”、退出

1. RESOURCES 中 skills 、agents、rules、commands 没有删除逻辑，现在只能导入不能删除，增加删除逻辑
2. 如果导入的 RESOURCES 已经存在，提示用户有重名 RESOURCES ，是否覆盖？

1. 关于 rules 的删除逻辑需要修复，因为 rules 支持目录和文件两种方式，所以需要支持可以删除目录下的单个文件的逻辑

1. 在 rules 中删除目录下单个 rule ，返回成功删除，但实际并没有被删除

2. 在 rules 中目录下的 rule 文件增加一个删除按钮，现在每次都需要点击查看 rule 详情才能删除

1. 修复在系统托盘中点击 “退出” 没有退出的问题

