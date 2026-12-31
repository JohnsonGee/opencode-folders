# OpenCode Folders

**English** · [简体中文](README.zh-CN.md) · [Version 1.0.0](package.json)

Group several folders into a named local project in OpenCode Desktop for Windows. Choose a primary folder for new sessions and use OpenCode’s native `@` picker to bring in files from the other folders.

[Install on Windows](#install-on-windows) · [Change the primary folder](#change-the-primary-folder) · [Build and test](#build-and-test)

![Edit a local project and make store-web the primary folder](docs/project-en.png)

For example, a project called **Storefront** could contain three separate repositories.

| Source folder | Role | How to use it |
| --- | --- | --- |
| `D:\work\store-api` | Primary | New drafts start here. |
| `D:\work\store-web` | Reference named `web` | Type `@web` to select the frontend repository. |
| `D:\work\store-docs` | Reference named `docs` | Type `@docs` to select the product documentation. |

The repositories keep their own files, Git history and branches. OpenCode continues to apply its [file access and editing permissions](https://opencode.ai/docs/references/#permissions).

## Add folders to an existing OpenCode project

On Home in OpenCode 2.7, select a project in the left column. **Source folders** lists the directories below the search box, with the primary folder first. On first use, the selected directory appears here. Choose **Manage**, add your other folders and save. Switching projects alone never creates a record.

After a primary change, you can still manage the same group from its old folder. If several projects reference a folder, **Manage** asks which project to edit. If the directory is itself a primary folder, that project takes priority.

## Create a local project

1. Clear the selection on Home and choose **New local project**. You can also use **+** in **Local projects** in the sidebar or below a new draft. Type `/folders` in a session to use its current folder.
2. Enter a unique project name and add your source folders. Hold Ctrl to select several folders in one directory, or paste one absolute path per line.
3. Choose the primary folder. Give each additional folder a short alias without the `@` prefix. A description tells the agent when that folder is relevant.
4. Save, then click the project name to open a new draft in the primary folder. In the composer, type `@` and select the references you want.

Try this after selecting `@web` and `@docs` in the example project.

> Compare the checkout form in @web with the request schema in @docs and the API in the current project. Report any missing fields.

The plugin follows OpenCode’s interface language, with English and Simplified Chinese available.

## Change the primary folder

Select a project on Home and choose **Manage**, or use **⋯ → Local project settings** in the local project list. Hover over a folder or click its name, choose **Set as primary** and save. The previous primary becomes a reference. Each directory can be primary for only one local project. This choice applies to drafts opened from this plugin. The built-in project picker continues to use OpenCode’s own project identities.

**Changing the primary folder leaves existing sessions in place by default.** To continue the current conversation in the new folder, explicitly select the option to move the current session. The original folder must remain in that project. OpenCode can also move child sessions in the same directory. The plugin checks their locations after the move.

Wait until the main session and its child sessions are idle. Archived sessions, individual child sessions and remote workspaces are ineligible. If OpenCode reports that a move could not be verified, check the session location before retrying. Saving the project and moving the session are separate operations.

## Local and shared data

- **Local projects** are stored in OpenCode’s plugin storage on this machine. Removing a folder or project from the list leaves its files on disk. Project definitions do not go into Git.
- **Advanced → Shared references** updates local directory entries in the selected project’s `references` after confirmation. Review the file path before saving. Same-drive paths are relative to the configuration file, while cross-drive paths can expose absolute paths in a commit. The plugin does not commit or push changes.
- The plugin checks `.opencode/opencode.jsonc`, `.opencode/opencode.json`, `opencode.jsonc` and `opencode.json` in that order, using the first file it finds. If none exists, sharing creates `opencode.jsonc` in the project directory. References inherited from other configurations, Git repository references and entries with variable substitutions are preserved.

Local storage controls where the project list is saved. OpenCode and your chosen model still determine how referenced content is processed. Hiding a reference from the picker does not restrict access.

## Install on Windows

**OpenCode Desktop 2.7** · Open `opencode.json` or `opencode.jsonc` under `%USERPROFILE%\.config\opencode\`. If you already have a `plugins` array, append only the package string.

```json
{
  "plugins": ["github:JohnsonGee/opencode-folders#main"]
}
```

Save the file and approve **OpenCode Folders** under **Settings → Extensions → Plugins**. [OpenCode checks for updates](https://opencode.ai/docs/plugins/#manage) automatically on `#main`.

**OpenCode Desktop 2.6** · Use the 2.6 plugin from the [Windows build](#build-and-test).

## Build and test

<details>
<summary>Developer guide</summary>

Use Node.js 22.12 or later and npm from the repository root.

```powershell
npm ci
npm test
npm run check:types
npm run test:host
npm run package:windows
```

`npm test` builds both editions and runs the automated tests. The host tests use an isolated OpenCode service. Set `OPENCODE_TEST_CLI` to the full path of the test CLI if Desktop is installed outside the default location. For the 2.6 build, set `FOLDERS_TEST_26=1` for the host test.

Packaging creates `release/Install.ps1` and the Windows plugin files. Running the installer selects the matching Desktop version.

For a visual smoke test, run `npm run test:desktop -- --sidebar --english --dark`. The isolated desktop tests require the matching OpenCode binaries. Use `RUNE_TEST_BIN` for a nondefault installation directory and `--v26` for 2.6.0. See [the contributor guide](AGENTS.md) for additional checks.

</details>

## Distribution and license

OpenCode Folders is available under the [MIT License](LICENSE). You may use it commercially, modify it and redistribute it. Keep the copyright and permission notices in all copies or substantial portions. The bundled JSONC parser retains [Microsoft’s MIT notice](plugin/LICENSE-jsonc-parser.md). The project is distributed through GitHub and local packages and has no npm release.
