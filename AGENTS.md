# OpenCode Folders contributor guide

This repository contains a Windows desktop plugin for OpenCode. Keep user projects, folders, prompts and credentials out of fixtures, documentation, screenshots and commits.

## Delivery and releases

- For completed work in the maintainer's checkout of `JohnsonGee/opencode-folders`, run the applicable checks, commit only the requested changes and automatically push the verified result to `origin/main`. For worktree tasks, commit locally, merge into local `main`, then run `git push origin main`. Verify the remote head and report the result. Respect any task-specific pause or change of target.
- This standing authorization covers only `main`. Publishing a worktree or feature branch always requires separate explicit approval.
- Keep the existing version for routine development, features, fixes, refactoring and documentation. Use the commit SHA to identify each change. A request to commit, merge or push does not authorize a release.
- Only change the version after the maintainer explicitly confirms a release. Keep `package.json`, the lockfile, both READMEs and generated manifests in sync. Create tags, publish GitHub Releases or publish to npm only when the maintainer has authorized those actions.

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
6. Start visual acceptance from the affected OpenCode screen with realistic existing state. On Home, select two native projects before saving any plugin groups. Check the source count, directory names, primary marker and exactly one action button, **Manage**, in the selected project's folder section. Recheck after cancel, draft restoration, save, switching projects, reopening and selecting the old folder after a primary change. With no selection and an empty catalog, check for a single create action. Verify that five folders fit without a scrollbar and that eight can be scrolled to the last row by wheel and by dragging the thumb, with the header fixed. Run `npm run test:home` on 2.7 and inspect the final screenshots.

Do not test against real sessions, change OpenCode permissions, publish packages or move user data as part of a routine test run. Use the original application's public plugin APIs and respect existing permission checks.
