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

在 OpenCode 2.7 主页左侧选中项目。搜索框下方的「源文件夹」会列出目录，排在第一位的是主文件夹。第一次使用时，这里会显示你选中的目录。点击「管理」，添加其他文件夹后保存。只切换项目不会创建记录。

切换主文件夹后，从原目录也能管理同一组文件夹。如果一个目录被多个项目引用，点击「管理」后再选择要编辑的项目。目录本身已是某个项目的主文件夹时，优先打开该项目。

## 新建本地项目

1. 在主页取消项目选择，点击「新建本地项目」。也可以在侧栏或新会话输入框下方打开「本地项目」，再点「＋」。想从当前会话目录开始时，输入 `/folders` 并选择命令。
2. 填写不重复的项目名称，添加源文件夹。同一目录下可以按住 Ctrl 多选，也可以粘贴多个绝对路径，每行一个。
3. 选定主文件夹，给其余目录设置简短的别名。别名不需要加 `@`。填写用途说明后，AI 能知道什么情况下适合查阅该目录。
4. 保存后点击项目名称，在主文件夹打开新草稿。输入 `@`，从候选列表选中要引用的目录。

以「在线商城」为例，选中 `@web` 和 `@docs` 后，可以这样提问。

> 对照 @web 里的结算表单、@docs 里的请求参数说明和当前项目的后端接口，列出缺失的字段。

插件提供简体中文和英文界面，默认跟随 OpenCode 的语言设置。

## 切换主文件夹

在主页选中项目后点击「管理」，或从本地项目列表中选择「⋯ → 本地项目设置」。鼠标悬停在文件夹上，或点击文件夹名称展开详情，选择「设为主要」并保存。此设置决定从插件打开新会话时使用的目录。OpenCode 自带的项目选择器仍按原有规则识别仓库。

原来的主文件夹会变成引用。一个目录只能作为一个本地项目的主文件夹。

**切换主文件夹默认保留已有会话的工作目录。** 如果希望沿用当前对话在新目录中继续工作，需要明确选择迁移当前会话，并把原目录保留在同一个本地项目中。OpenCode 可能同时迁移原目录下的关联子会话，插件会在操作后核对这些会话的位置。

请等主会话和关联子会话结束运行后再迁移。已归档会话、单独的子会话和远程工作区不支持此操作。项目保存和会话迁移分别执行。如果提示无法确认迁移结果，请先核对会话实际位置，再决定是否重试。

## 本机数据与项目共享

- **本地项目**保存在这台电脑的 OpenCode 插件存储中。移除项目或文件夹只会取消关联，磁盘上的原文件会保留。创建本地项目不会把项目清单写入 Git 仓库。
- **高级设置 → 项目共享**在确认后更新项目配置文件里 `references` 的本地目录条目。保存前请核对文件路径。同盘目录使用相对于配置文件的路径，跨盘目录可能写入绝对路径，提交前请检查。插件不会自动提交或推送。
- 如果有多份配置，插件依次查找 `.opencode/opencode.jsonc`、`.opencode/opencode.json`、`opencode.jsonc`、`opencode.json`，使用找到的第一份。都不存在时，项目共享会在项目目录新建 `opencode.jsonc`。从其他配置继承的引用、Git 仓库引用和含变量的条目会保留。

本机存储决定的是项目清单的保存位置。AI 使用引用时，内容仍按 OpenCode 和所选模型的规则处理。隐藏候选项不会限制文件访问权限。

## 在 Windows 上安装

**OpenCode Desktop 2.7** · 打开 `%USERPROFILE%\.config\opencode\` 下的 `opencode.json` 或 `opencode.jsonc`。如果已有 `plugins` 数组，只追加下面的插件地址。

```json
{
  "plugins": ["github:JohnsonGee/opencode-folders#main"]
}
```

保存后，在「设置 → 扩展 → 插件」中确认启用 **OpenCode Folders**。[OpenCode 会自动跟踪主分支更新](https://opencode.ai/docs/plugins/#manage)。

**OpenCode Desktop 2.6** · 请使用 [Windows 构建](#构建与测试)中的 2.6 版插件。

## 构建与测试

<details>
<summary>开发者指南</summary>

使用 Node.js 22.12 或更高版本及 npm，在仓库根目录运行以下命令。

```powershell
npm ci
npm test
npm run check:types
npm run test:host
npm run package:windows
```

`npm test` 构建两个版本并执行自动化测试。宿主测试使用隔离的 OpenCode 服务。如果桌面端安装在其他位置，可将 `OPENCODE_TEST_CLI` 设为测试用 CLI 的完整路径。验证 2.6 时，将宿主测试的环境变量 `FOLDERS_TEST_26` 设为 `1`。

打包命令会生成 `release/Install.ps1` 和对应的 Windows 插件文件。执行安装脚本时会自动选择与桌面端匹配的版本。

可通过 `npm run test:desktop -- --sidebar --dark` 运行隔离桌面验收。使用 `RUNE_TEST_BIN` 指定非默认的桌面程序目录，2.6.0 另加 `--v26`，英文模式另加 `--english`。其他检查见[协作指南](AGENTS.md)。

</details>

## 发布与许可

OpenCode Folders 采用 [MIT 许可证](LICENSE)，可商用、修改和再分发。分发本软件的副本或实质性部分时，请保留版权和许可声明。随包提供的 JSONC 解析器保留 [Microsoft 的 MIT 声明](plugin/LICENSE-jsonc-parser.md)。项目通过 GitHub 和本地安装包分发，尚未发布到 npm。
