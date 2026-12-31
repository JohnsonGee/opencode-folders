# OpenCode Folders

[English](README.md) · **简体中文** · [版本 1.0.0](package.json)

在 Windows 版 OpenCode Desktop 里，把多个文件夹组成一个有名称的本地项目。选一个主文件夹作为新会话的工作目录，其他文件夹就能在 OpenCode 原生的 `@` 列表里按别名引用。

[在 Windows 上安装](#在-windows-上安装) · [切换主文件夹](#切换主文件夹) · [构建与测试](#构建与测试)

![编辑本地项目并将 store-web 设为主要文件夹](docs/project-zh-CN.png)

例如，可以把三个独立仓库放进同一个「在线商城」项目。

| 源文件夹 | 用途 | 使用方式 |
| --- | --- | --- |
| `D:\work\store-api` | 主文件夹 | 新草稿从这个目录开始 |
| `D:\work\store-web` | 前端仓库，别名为 `web` | 输入 `@web` 并选中对应目录 |
| `D:\work\store-docs` | 产品文档，别名为 `docs` | 输入 `@docs` 并选中对应目录 |

各仓库保留自己的文件、Git 历史和分支。访问和编辑文件仍遵循 [OpenCode 的权限设置](https://opencode.ai/zh/docs/references/#权限)。

## 给已有项目添加源文件夹

在主页左侧选中已有项目，点击右侧「本地项目设置」或「＋」。编辑窗口会带入当前目录，标记为「主要」，并载入已保存的源文件夹。直接添加其他目录，检查后保存即可。只切换项目不会创建记录。

如果选中的是引用目录，下方会列出关联的本地项目及各自的主目录。点击对应的「本地项目设置」即可编辑。要查看所有项目或单独新建，请点「全部本地项目」。

## 新建本地项目

1. 点击侧栏「本地项目」或「全部本地项目」里的「＋」。没有显示侧栏时，在新会话输入框下方点「本地项目」。如果想从当前会话目录开始，输入 `/folders` 并选择命令。
2. 填写不重复的项目名称，添加源文件夹。同一目录下可以按住 Ctrl 多选，也可以粘贴多个绝对路径，每行一个。
3. 选定主文件夹，给其余目录设置简短的别名。别名不需要加 `@`。填写用途说明后，AI 能知道什么情况下适合查阅该目录。
4. 保存后点击项目名称，在主文件夹打开新草稿。输入 `@`，从候选列表选中要引用的目录。

以「在线商城」为例，选中 `@web` 和 `@docs` 后，可以这样提问。

> 对照 @web 里的结算表单、@docs 里的请求参数说明和当前项目的后端接口，列出缺失的字段。

插件提供简体中文和英文界面，默认跟随 OpenCode 的语言设置。

## 切换主文件夹

点击项目名旁的「⋯ → 本地项目设置」。鼠标悬停在文件夹上，或点击文件夹名称展开详情，选择「设为主要」。此设置决定从插件打开新会话时使用的目录。OpenCode 自带的项目选择器仍按原有规则识别仓库。

原来的主文件夹会变成引用。一个目录只能作为一个本地项目的主文件夹。

**切换主文件夹默认保留已有会话的工作目录。** 如果希望沿用当前对话在新目录中继续工作，需要明确选择迁移当前会话，并把原目录保留在同一个本地项目中。OpenCode 可能同时迁移原目录下的关联子会话，插件会在操作后核对这些会话的位置。

请等主会话和关联子会话结束运行后再迁移。已归档会话、单独的子会话和远程工作区不支持此操作。项目保存和会话迁移分别执行。如果提示无法确认迁移结果，请先核对会话实际位置，再决定是否重试。

## 本机数据与项目共享

- **本地项目**保存在这台电脑的 OpenCode 插件存储中。移除项目或文件夹只会取消关联，磁盘上的原文件会保留。创建本地项目不会把项目清单写入 Git 仓库。
- **高级设置 → 项目共享**在确认后更新项目配置文件里 `references` 的本地目录条目。保存前请核对文件路径。同盘目录使用相对于配置文件的路径，跨盘目录可能写入绝对路径，提交前请检查。插件不会自动提交或推送。
- 如果有多份配置，插件依次查找 `.opencode/opencode.jsonc`、`.opencode/opencode.json`、`opencode.jsonc`、`opencode.json`，使用找到的第一份。都不存在时，项目共享会在项目目录新建 `opencode.jsonc`。从其他配置继承的引用、Git 仓库引用和含变量的条目会保留。

本机存储决定的是项目清单的保存位置。AI 使用引用时，内容仍按 OpenCode 和所选模型的规则处理。隐藏候选项不会限制文件访问权限。

## 在 Windows 上安装

请连接 OpenCode Desktop 内置的本机服务，**任选一种安装方式**。这是社区独立开发的插件，使用 OpenCode 的[实验性桌面插件接口](https://opencode.ai/docs/build/plugins/gui/)。

| OpenCode Desktop 版本 | 对应安装方式或目录 | 桌面插件权限 |
| --- | --- | --- |
| 2.7.x | Windows 安装脚本、GitHub 仓库根目录或 `dist-rune/opencode-folders/` | `server-rpc`、`process` |
| 2.6.x | Windows 安装脚本或 `dist-rune26/opencode-folders/` | `server-write`、`process` |

### 在 2.7 上从 GitHub 安装或加载本地仓库

如果系统路径中已有 OpenCode 命令行工具，可以运行[插件安装命令](https://opencode.ai/docs/plugins/#manage)。

```powershell
opencode plugin add 'github:JohnsonGee/opencode-folders#main'
```

也可以在全局 `opencode.jsonc` 的 `plugins` 数组中添加 [JohnsonGee/opencode-folders](https://github.com/JohnsonGee/opencode-folders) 在本机的仓库根目录。请替换下面的示例路径，并保留你原有的插件条目。

```json
{
  "plugins": ["D:/tools/opencode-folders"]
}
```

根目录的 `package.json` 加载 `plugin/server.mjs` 和 `plugin/gui/plugin.toml`。使用 2.6 时，请按下文步骤构建，然后将配置路径指向 `D:/tools/opencode-folders/dist-rune26/opencode-folders`。

### 在 2.6 或 2.7 上使用 Windows 安装脚本

解压 Windows 安装包，在解压目录打开 PowerShell，执行 `.\Install.ps1`。脚本会选择对应版本，校验文件后将本地插件复制到 OpenCode 插件目录，不会覆盖已有的不同文件。可先执行 `.\Install.ps1 -CheckOnly` 预览。

### 更新方式

使用上面的 `#main` 安装命令时，[OpenCode 官方包管理器](https://opencode.ai/docs/plugins/#manage)会在启动时及每 24 小时检查更新。跟踪分支会收到主分支上的每次提交，包括正式发布之间的变更。希望手动更新时，安装命令中可去掉 `#main`。已安装跟踪版的用户可运行以下命令检查更新，并单独更新本插件。

```powershell
opencode plugin check
opencode plugin update 'github:JohnsonGee/opencode-folders#main'
```

希望尽早收到发布通知时，可订阅仓库的 [GitHub Releases](https://github.com/JohnsonGee/opencode-folders/releases)。本地检出目录和手动复制的安装包不参与自动更新。桌面端可能要求再次确认变更后的插件。插件不运行自己的更新服务。

### 首次启用

在「设置 → 扩展 → 插件」中核对并允许插件运行。两个版本调用本机插件服务所需的权限不同。`process` 权限用于通过 PowerShell 7 打开 Windows 多选文件夹对话框。如果多选不可用，可以逐个添加，也可以一次粘贴多行路径。更新插件后，OpenCode 可能要求重新确认权限。

如果 `@` 列表里找不到引用，请先确认主文件夹和别名，再刷新项目或执行 `/reload`。请避免重复安装相同 ID 的插件。

## 构建与测试

使用 Node.js 22.12 或更高版本及 npm，在仓库根目录运行以下命令。

```powershell
npm ci
npm test
npm run check:types
npm run test:host
npm run package:windows
```

`npm test` 构建两个版本并执行自动化测试。宿主测试使用隔离的 OpenCode 服务。如果桌面端安装在其他位置，可将 `OPENCODE_TEST_CLI` 设为测试用 CLI 的完整路径。验证 2.6 时，将宿主测试的环境变量 `FOLDERS_TEST_26` 设为 `1`。

打包命令会生成 `release/Install.ps1` 和对应的 Windows 插件文件。如需安装到本机，请另行执行生成的安装脚本。

可通过 `npm run test:desktop -- --sidebar --dark` 运行隔离桌面验收。使用 `RUNE_TEST_BIN` 指定非默认的桌面程序目录，2.6.0 另加 `--v26`，英文模式另加 `--english`。其他检查见[协作指南](AGENTS.md)。

## 发布与许可

OpenCode Folders 是独立的社区项目，当前通过 GitHub 和本地安装包分发，尚未发布到 npm，也尚未指定开源许可证。随包提供的 JSONC 解析器保留其[第三方许可证](plugin/LICENSE-jsonc-parser.md)。
