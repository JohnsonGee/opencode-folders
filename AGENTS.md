# OpenCode Folders contributor guide

This repository contains a Windows desktop plugin for OpenCode. Keep user projects, folders, prompts and credentials out of fixtures, documentation, screenshots and commits.

## Architecture

- `src/rune.ts` uses the public OpenCode GUI API. Keep changes compatible with both supported contracts and update English and Simplified Chinese together.
- `src/projects.mjs` owns the project catalog. The first source folder is the primary folder. A folder can be primary for only one project. Additional folders use OpenCode References.
- `src/service.mjs` coordinates local references and shared configuration. Keep the plugin ID stable.
- `src/project-config.mjs` edits project JSONC after explicit confirmation. Preserve comments, unrelated keys, Git sources, permissions and edits made by other processes.
- `src/move.mjs` moves an eligible idle session only on request. Preserve all other sessions and report saved project changes separately from move failures.
- `plugin/` is the generated GitHub installation target. Edit source files and run `npm run bundle` to regenerate it. Keep the parser license with the bundle. Avoid Git dependency preparation hooks, including a script named `build`. The packaged OpenCode CLI cannot run a nested npm installation.

## Checks

1. Use Node.js 22.12 or later. Run `npm ci` and `npm test` before shipping.
2. Run `npm run check:types` against the published OpenCode GUI declarations. Run `npm run test:host` with each supported CLI for changes to storage, references or session moves.
3. For GUI changes, use isolated Rune Drive fixtures. Inspect the actual light and dark layouts, create a project, swap the primary folder, open a draft, reopen the app and remove the project. Check both languages, long paths and the layout without a visible sidebar.
4. Build the Windows distribution with `npm run package:windows`. Verify the checksums for both manifests and test installation in an isolated configuration directory.
5. Confirm the tracked bundle matches the build. Keep installer output, local databases, machine-specific paths and temporary test profiles out of Git.

Do not test against real sessions, change OpenCode permissions, publish packages or move user data as part of a routine test run. Use the original application's public plugin APIs and respect existing permission checks.
