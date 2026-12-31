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

Select a project in the left column on Home. Choose **Local project settings** or **+** in the Local projects section. The editor starts with the selected folder marked **Primary** and loads any saved sources. Add the other folders and save. Switching the selection alone never creates a project.

If the selected folder is a reference, the associated projects appear below it with their actual primary folders. Open the matching project's settings to edit its sources. Use **All local projects** to browse the full list or create a separate project.

## Create a local project

1. Choose **+** in the sidebar's **Local projects** section or in **All local projects**. When the sidebar is hidden, choose **Local projects** below a new draft. You can also type `/folders` in a session to use its current folder.
2. Enter a unique project name and add your source folders. Hold Ctrl to select several folders in one directory, or paste one absolute path per line.
3. Choose the primary folder. Give each additional folder a short alias without the `@` prefix. A description tells the agent when that folder is relevant.
4. Save, then click the project name to open a new draft in the primary folder. In the composer, type `@` and select the references you want.

Try this after selecting `@web` and `@docs` in the example project.

> Compare the checkout form in @web with the request schema in @docs and the API in the current project. Report any missing fields.

The plugin follows OpenCode’s interface language, with English and Simplified Chinese available.

## Change the primary folder

Choose **⋯ → Local project settings**. Hover over a folder or click its name and select **Set as primary**. The previous primary becomes a reference. Each directory can be primary for only one local project. This choice applies to drafts opened from this plugin. The built-in project picker continues to use OpenCode’s own project identities.

**Changing the primary folder leaves existing sessions in place by default.** To continue the current conversation in the new folder, explicitly select the option to move the current session. The original folder must remain in that project. OpenCode can also move child sessions in the same directory. The plugin checks their locations after the move.

Wait until the main session and its child sessions are idle. Archived sessions, individual child sessions and remote workspaces are ineligible. If OpenCode reports that a move could not be verified, check the session location before retrying. Saving the project and moving the session are separate operations.

## Local and shared data

- **Local projects** are stored in OpenCode’s plugin storage on this machine. Removing a folder or project from the list leaves its files on disk. Project definitions do not go into Git.
- **Advanced → Shared references** updates local directory entries in the selected project’s `references` after confirmation. Review the file path before saving. Same-drive paths are relative to the configuration file, while cross-drive paths can expose absolute paths in a commit. The plugin does not commit or push changes.
- The plugin checks `.opencode/opencode.jsonc`, `.opencode/opencode.json`, `opencode.jsonc` and `opencode.json` in that order, using the first file it finds. If none exists, sharing creates `opencode.jsonc` in the project directory. References inherited from other configurations, Git repository references and entries with variable substitutions are preserved.

Local storage controls where the project list is saved. OpenCode and your chosen model still determine how referenced content is processed. Hiding a reference from the picker does not restrict access.

## Install on Windows

Use **one installation method** with OpenCode Desktop’s built-in local server. This community plugin uses OpenCode’s [experimental GUI API](https://opencode.ai/docs/build/plugins/gui/).

| OpenCode Desktop | Installation target | GUI capabilities |
| --- | --- | --- |
| 2.7.x | Windows installer, GitHub repository root or `dist-rune/opencode-folders/` | `server-rpc`, `process` |
| 2.6.x | Windows installer or `dist-rune26/opencode-folders/` | `server-write`, `process` |

### GitHub or a local checkout on 2.7

With the OpenCode CLI available on your PATH, run the [plugin installation command](https://opencode.ai/docs/plugins/#manage).

```powershell
opencode plugin add 'github:JohnsonGee/opencode-folders#main'
```

Alternatively, add the path to your local checkout of [JohnsonGee/opencode-folders](https://github.com/JohnsonGee/opencode-folders) to the `plugins` array in your global `opencode.jsonc`. Replace the example path and keep any existing entries.

```json
{
  "plugins": ["D:/tools/opencode-folders"]
}
```

The root `package.json` loads `plugin/server.mjs` and `plugin/gui/plugin.toml`. For 2.6, build the matching package below and point the same setting at `D:/tools/opencode-folders/dist-rune26/opencode-folders` instead.

### Windows installer on 2.6 or 2.7

From the extracted Windows package, run `.\Install.ps1` in PowerShell. It verifies the checksums and copies the appropriate local plugin into OpenCode's plugin directory. Use `.\Install.ps1 -CheckOnly` for a preview. It will never overwrite a different package.

### Updates

The [OpenCode package manager](https://opencode.ai/docs/plugins/#manage) checks tracked branches such as `#main` at startup and every 24 hours. The branch follows every commit on main, including changes between releases. Install without the suffix if you prefer manual updates. For the tracked installation above, check or update only this package with the commands below.

```powershell
opencode plugin check
opencode plugin update 'github:JohnsonGee/opencode-folders#main'
```

For announcements, subscribe to [GitHub releases](https://github.com/JohnsonGee/opencode-folders/releases). Manually copied folders and local checkouts are outside the package manager's auto-update cycle. Desktop can ask you to review changed files again. The plugin runs no updater of its own.

### First launch

Review and approve the plugin in **Settings → Extensions → Plugins**. The two builds use different permissions for calls to the local plugin service. The `process` permission lets the plugin launch a Windows folder picker through PowerShell 7. If multi-select is unavailable, add one folder at a time or paste several paths. You may need to approve the plugin again after an update.

If a reference does not appear, check the primary folder and alias, then refresh the project or run `/reload`. Avoid duplicate installations with the same plugin ID.

## Build and test

Use Node.js 22.12 or later and npm from the repository root.

```powershell
npm ci
npm test
npm run check:types
npm run test:host
npm run package:windows
```

`npm test` builds both editions and runs the automated tests. The host tests use an isolated OpenCode service. Set `OPENCODE_TEST_CLI` to the full path of the test CLI if Desktop is installed outside the default location. For the 2.6 build, set `FOLDERS_TEST_26=1` for the host test.

Packaging creates `release/Install.ps1` and the matching Windows plugin files. Run the installer separately to install the build locally.

For a visual smoke test, run `npm run test:desktop -- --sidebar --english --dark`. The isolated desktop tests require the matching OpenCode binaries. Use `RUNE_TEST_BIN` for a nondefault installation directory and `--v26` for 2.6.0. See [the contributor guide](AGENTS.md) for additional checks.

## Distribution

OpenCode Folders is an independent community project. This version is distributed through GitHub and local packages. It has no npm release or open-source license at present. The bundled JSONC parser retains its [third-party license](plugin/LICENSE-jsonc-parser.md).
