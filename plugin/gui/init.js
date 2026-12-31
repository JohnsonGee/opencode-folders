// src/contract.mjs
var ID = "opencode-folders";
var string = { type: "string" };
var shape = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false
});
var row = shape({ name: string, path: string, description: string, hidden: { type: "boolean" } });
var rpc = {
  id: ID,
  methods: {
    catalog: { input: shape({}), output: { type: "object" } },
    put: {
      input: shape({
        id: string,
        revision: string,
        name: string,
        folders: { type: "array", items: row }
      }),
      output: { type: "object" }
    },
    forget: { input: shape({ id: string, revision: string }), output: { type: "object" } },
    switchSession: {
      input: shape({ id: string, revision: string, sessionID: string, from: string, to: string }),
      output: { type: "object" }
    },
    list: { input: shape({}), output: { type: "object" } },
    save: {
      input: shape({
        root: string,
        scope: { type: "string", enum: ["project"] },
        revision: string,
        entries: { type: "array", items: row }
      }),
      output: { type: "object" }
    }
  },
  events: {}
};
function aliasError(name) {
  if (!name) return "请填写别名";
  if (name === "__proto__" || /[\s,@\x60/\\\x00-\x1f\x7f]|\{(?:env|file):/i.test(name))
    return "别名不能包含空格、@、斜线、逗号、反引号或配置变量";
  return "";
}
function suggest(path, taken) {
  const base = path.split(/[\\/]/).filter(Boolean).pop() ?? "";
  const clean = base.replace(/[^\p{L}\p{N}_.-]+/gu, "-").replace(/^[.\-]+|[.\-]+$/g, "");
  const stem = aliasError(clean) ? "folder" : clean;
  let name = stem;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = stem + "-" + n;
  return name;
}
function rowData({ name, path, description, hidden }) {
  return { name, path, description, hidden };
}

// src/rows.mjs
var folderKey = (p) => p.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
var otherScope = (scope) => scope === "local" ? "project" : "local";
function sameEntry(a, b) {
  return !a.git && !b.git && a.name === b.name && folderKey(a.path) === folderKey(b.path) && a.description === b.description && a.hidden === b.hidden;
}
function inventory(state, scope, rows, visible = []) {
  const elsewhere = state[otherScope(scope)].entries.filter(
    (r) => !visible.some((other) => sameEntry(r, other))
  );
  const all = [...elsewhere, ...state.inherited, ...rows];
  return {
    names: new Set([...state.project.reserved, ...all.map((r) => r.name)].map((n) => n.toLowerCase())),
    paths: new Set([state.root, ...all.map((r) => r.path)].map(folderKey))
  };
}
function incoming(paths, state, scope, rows) {
  const { names, paths: seen } = inventory(state, scope, rows);
  const added = [];
  for (const path of paths) {
    if (seen.has(folderKey(path))) continue;
    const name = suggest(path, names);
    added.push({ name, path, description: "", hidden: false });
    names.add(name.toLowerCase());
    seen.add(folderKey(path));
  }
  return added;
}
function errors(state, scope, rows) {
  if (!state) return [];
  const { names, paths } = inventory(state, scope, [], rows);
  return rows.map((r) => {
    const key = r.name.toLowerCase(), folder = folderKey(r.path);
    const problem = aliasError(r.name) || (names.has(key) ? "别名已被使用，请修改" : "") || (paths.has(folder) ? "该文件夹已添加或是当前项目" : "");
    names.add(key);
    paths.add(folder);
    return problem;
  });
}

// src/messages.mjs
var english = {
  // Project catalog and primary folder
  "项目已在其他窗口更改，请刷新后重试。": "The project changed in another window. Refresh and try again.",
  "远程工作区不能修改本地项目。": "Remote workspaces cannot edit local projects.",
  "本地项目清单格式有误，已停止写入并保留原数据。": "The local project list is invalid. Your original data has been preserved.",
  "请连接本机的 OpenCode 服务。": "Connect to the local OpenCode server.",
  "项目清单刚刚又有变化，请刷新后核对。": "The project list changed again. Refresh to review the latest version.",
  "项目已保存，部分目录暂未刷新，请重开项目或执行 /reload。": "Project saved. Some folders have not refreshed yet. Reopen the project or run /reload.",
  "请填写有效的项目名称。": "Enter a valid project name.",
  "本地项目名称已存在。": "A local project already uses this name.",
  "请先选择主文件夹。": "Choose a primary folder first.",
  "主文件夹与当前项目位置不符，请选择实际路径后重试。": "The primary folder does not match the project location. Choose the actual folder and try again.",
  "已保存，请检查同名引用或执行 /reload 重新加载。": "Saved. Check for duplicate reference names or run /reload.",
  "已保存，但无法确认引用是否刷新，请重新打开项目。": "Saved. Reopen the project to check whether the references have refreshed.",
  "当前会话与目标主目录不属于同一项目，请重新选择。": "Choose a primary folder in the same project as the current session.",
  "新主目录尚未加载，请打开目标项目后再移动会话。": "The new primary folder has not loaded yet. Open the target project before moving this session.",
  "新主目录的引用尚未生效，未移动当前会话。": "The new primary folder’s references are not active yet. The session stayed in its original folder.",
  // Project configuration
  "项目配置已被其他窗口或程序修改，请重新加载后再保存。": "Another window or program changed the project configuration. Reload it before saving.",
  "无法确定项目目录。": "Cannot determine the project folder.",
  "当前目录为 OpenCode 全局配置，禁止作为项目配置写入。": "This is the global OpenCode configuration folder. Choose a project folder instead.",
  "项目的 .opencode 是链接，不支持写入。": "Cannot write to the project’s .opencode folder because it is a link.",
  "请使用常规项目配置文件，不支持链接或特殊文件。": "Choose a regular project configuration file. Links and special files are unsupported.",
  "项目配置及 references 必须是 JSON 对象。": "The project configuration and references must both be JSON objects.",
  "项目配置中存在重复键，请修复后重试。": "Remove duplicate keys from the project configuration and try again.",
  "项目配置必须使用 UTF-8 编码。": "Save the project configuration as UTF-8.",
  "无效的项目文件夹列表。": "Invalid project folder list.",
  "引用别名格式不正确。": "Invalid reference alias.",
  "无效的项目文件夹信息。": "Invalid project folder details.",
  "共享引用不能包含配置变量。": "Shared references cannot contain configuration variables.",
  "项目配置正在保存，请稍后重试。": "The project configuration is being saved. Try again shortly.",
  "项目配置校验失败，未写入。": "The project configuration failed validation. No changes were written.",
  "配置已写入，未能清理临时锁。请检查目录权限。": "Configuration saved. The temporary lock could not be removed. Check the folder permissions.",
  "项目配置已写入，但未能回读。请刷新后检查。": "Project configuration saved. Refresh to verify it because the file could not be read back.",
  // Sessions
  "无法读取当前会话，请刷新后检查。": "Cannot read the current session. Refresh and check again.",
  "当前会话不存在或已归档。": "The current session is missing or archived.",
  "请在主会话操作，不能单独移动子会话。": "Open the parent session. A child session cannot be moved on its own.",
  "只支持移动本机工作目录中的会话。": "Only sessions in local working folders can be moved.",
  "会话已切换目录，请刷新后再操作。": "The session has changed folders. Refresh before continuing.",
  "会话正在运行，请等它结束后再移动。": "Wait for the session to finish before moving it.",
  "无法核对子会话，暂未移动。": "Could not verify the child sessions. No sessions were moved.",
  "有子会话正在运行，请等它结束后再移动。": "Wait for all child sessions to finish before moving this session.",
  "子会话列表发生变化，请刷新后重试。": "The list of child sessions has changed. Refresh and try again.",
  "请选择本机的完整目标目录。": "Choose the full path to a local destination folder.",
  "原目录或目标目录已失效、不可读或不在本机。": "The source or destination folder is missing, unreadable or on another machine.",
  "目标目录与当前目录相同。": "The session is already in the destination folder.",
  "请先打开已有的主会话。": "Open an existing parent session first.",
  "本机项目位置已变化，请重新打开资源文件夹。": "The local project location has changed. Reopen the folder manager.",
  "正在移动当前会话，请勿重复操作。": "This session is already being moved. Please wait.",
  "未确认当前会话已移至目标目录，请先刷新核对，避免重复移动。": "Could not confirm the move. Refresh and check the session folder before trying again.",
  "主会话已移动，部分子会话未确认跟随，请检查。": "The parent session moved. Check the child sessions because some moves could not be confirmed.",
  "已确认主会话位置变更，但移动过程中出现异常，请核对关联会话。": "The parent session moved, but an error occurred during the move. Check the linked sessions.",
  // Folder validation, storage and refresh
  "无法处理资源文件夹，请检查目录和访问权限。": "Cannot manage these folders. Check their paths and permissions.",
  "未收到文件夹列表。": "No folder list was supplied.",
  "请使用文件夹的完整路径，并检查别名和用途。": "Use an absolute folder path and check the alias and description.",
  "请选择有效的 Windows 文件夹。": "Choose a valid Windows folder.",
  "资源文件夹列表已经变化，请刷新后再保存。": "The folder list has changed. Refresh before saving.",
  "项目位置已变化，请重新打开管理窗口。": "The project location has changed. Reopen the folder manager.",
  "已保存，但当前引用与配置还不一致。请刷新检查同名引用，或在输入框执行 /reload。": "Saved. Active references still differ from the configuration. Refresh and check for duplicate aliases or run /reload.",
  路径不是文件夹: "The path is not a folder",
  文件夹不存在: "Folder not found",
  没有读取权限: "Read access denied",
  无法访问文件夹: "Cannot access this folder",
  检查文件夹超时: "Folder check timed out",
  网络路径未自动检测: "Network path not checked automatically",
  请填写别名: "Enter an alias",
  "别名不能包含空格、@、斜线、逗号、反引号或配置变量": "Aliases cannot contain whitespace, @, slashes, commas, backticks or configuration variables",
  "别名已被使用，请修改": "This alias is already in use. Choose another one.",
  该文件夹已添加或是当前项目: "This folder is already listed or is the current project folder."
};
function folderIssue(issue, alias = "") {
  const label = alias || "the primary folder";
  switch (issue) {
    case "路径不是文件夹":
      return alias ? alias + " does not point to a folder." : "The primary path is not a folder.";
    case "文件夹不存在":
      return alias ? "No folder was found for " + alias + "." : "The primary folder does not exist.";
    case "没有读取权限":
      return "Read access denied for " + label + ".";
    case "无法访问文件夹":
      return "Cannot access " + label + ".";
    case "检查文件夹超时":
      return "Timed out while checking " + label + ".";
    default:
      return "";
  }
}
var readback = "已保存，重新读取失败。请执行 /reload 后重新检查。";
function translate(s) {
  if (typeof s !== "string" || !/[\u4e00-\u9fff]/.test(s)) return s;
  if (english[s]) return english[s];
  if (s.startsWith(readback)) {
    const detail = s.slice(readback.length);
    return "Saved. Could not read back the changes. Run /reload and check again." + (detail ? " " + translate(detail) : "");
  }
  let match = /^项目配置第 (\d+) 行附近的 JSON 格式有误，请修复后重试。$/.exec(s);
  if (match)
    return "Fix the invalid JSON near line " + match[1] + " of the project configuration and try again.";
  match = /^此主目录已归属「(.+)」，请直接编辑该项目。$/.exec(s);
  if (match) return "This primary folder already belongs to “" + match[1] + "”. Edit that project instead.";
  match = /^别名 @(.+) 已被占用(，请换一个别名)?。$/.exec(s);
  if (match)
    return "The alias @" + match[1] + " is already in use." + (match[2] ? " Choose another alias." : "");
  match = /^已添加该文件夹，或它就是当前项目目录。请检查 @(.+)。$/.exec(s);
  if (match) return "Check @" + match[1] + ". This folder is already listed or is the current project folder.";
  match = /^主文件夹(.+)，请重新选择。$/.exec(s);
  if (match) {
    const message = folderIssue(match[1]);
    if (message) return message + " Choose another primary folder.";
  }
  match = /^@([^\s]+) (.+)，请重新选择。$/.exec(s);
  if (match) {
    const message = folderIssue(match[2], "@" + match[1]);
    if (message) return message + " Choose another folder.";
  }
  return s;
}

// src/rune.ts
var plugin = require("@opencode/plugin");
var ui = require("@opencode/ui");
var leaf = (s) => {
  const path = s.replace(/[\\/]+$/, "");
  return path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1) || s;
};
var short = (s, n = 48) => s.length <= n ? s : s.slice(0, 10) + "…" + s.slice(11 - n);
var pathKey = (s) => s.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
var equal = (a, b) => pathKey(a) === pathKey(b);
var currentRow = (root, known) => ({
  path: root,
  name: suggest(root, new Set(known.map((x) => x.name.toLowerCase()))),
  description: "",
  hidden: false
});
var dialogID = "manager";
var libraryID = "projects";
function pickerScript(zh) {
  return [
    "$ErrorActionPreference='Stop'",
    "[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)",
    "Add-Type -AssemblyName PresentationFramework",
    "$d=[Microsoft.Win32.OpenFolderDialog]::new()",
    "$d.Multiselect=$true",
    zh ? "$d.Title='添加源文件夹（按住 Ctrl 可多选）'" : "$d.Title='Add source folders (Ctrl to select multiple)'",
    "if($d.ShowDialog() -eq $true){ConvertTo-Json -Compress -InputObject @($d.FolderNames)}else{'[]'}"
  ].join("; ");
}
module.exports = plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server"), Servers = ctx.GetService("Servers");
  const Sessions = ctx.GetService("Sessions"), Composer = ctx.GetService("Composer");
  const Workspace = ctx.GetService("Workspace"), Layout = ctx.GetService("Layout");
  const System = ctx.GetService("System"), Menu = ctx.GetService("Menu");
  const Toast = ctx.GetService("Toast"), Dialog = ctx.GetService("Dialog"), i18n = ctx.GetService("I18n");
  const changed = ctx.CreateSignal();
  const redraw = () => changed.Fire();
  const zh = () => i18n.Locale().id.startsWith("zh") || i18n.Locale().tag.toLowerCase().startsWith("zh");
  const t = (cn, en) => zh() ? cn : en;
  const tr = (message) => zh() ? message : translate(message);
  const reason = (e) => e?.message ? tr(e.message) : t("请检查本机服务。", "Check the local OpenCode service.");
  const local = () => Servers.Current() === "local" && Server.IsLocal();
  const current = () => Sessions.Routed()?.directory || (Composer.Active() ? Composer.Directory() : "");
  const heading = () => t("本地项目", "Local projects");
  const settings = () => t("本地项目设置", "Local project settings");
  const newTitle = () => t("新建本地项目", "New local project");
  const removeTitle = () => t("移除本地项目", "Remove local project");
  const projectName = ctx.CreateEditor(""), alias = ctx.CreateEditor(""), description = ctx.CreateEditor(""), pathsEditor = ctx.CreateEditor("");
  for (const e of [projectName, alias, description, pathsEditor]) e.Changed.Connect(redraw);
  i18n.Changed.Connect(redraw);
  let items = [];
  let ready = false, fetching = false, opening = false, collapsed = false, problem = "";
  let epoch = 0, generation = 0;
  let page;
  let selected;
  let scope = "local", directory = "", nativeName = "", warning = "", error = "", busy = "";
  let rows = [], edit = -1, removed;
  let pasting = false, move = false, defaults = "", boundSession = "", draftKey = "", showMore = false;
  let drafts = [];
  let returnToList = false;
  const shownRows = () => rows.map((r, i) => i === edit ? { ...r, name: alias.Text(), description: description.Text() } : r);
  const signature = () => JSON.stringify([scope === "local" ? projectName.Text() : "", shownRows().map(rowData)]);
  const dirty = () => defaults !== signature();
  const groupFor = (dir) => items.find((g) => equal(g.folders[0].path, dir));
  const acting = () => busy !== "" || !local();
  async function call(method, input = {}, dir = "") {
    const opts = { server: "local", timeout: 35 };
    if (dir) opts.directory = dir;
    for (let n = 0; n < 6; n++) {
      if (!local()) throw Error(t("请选择内置本机服务。", "Select the built-in local server."));
      const res = await Server.RpcAsync(ID, method, input, opts);
      if (res.ok && res.json?.output) {
        const result = res.json.output;
        if (!result.ok) throw Error(result.error || t("操作失败。", "Operation failed."));
        return result;
      }
      if ((method === "list" || method === "catalog") && res.json?.type === "rpc.unavailable" && n < 5) {
        await task.wait([0.1, 0.2, 0.4, 0.8, 1.4][n]);
        continue;
      }
      if (res.json?.type === "rpc.unavailable")
        throw Error(t("插件尚未就绪，请刷新或执行 /reload。", "Plugin unavailable. Refresh or run /reload."));
      throw Error(res.json?.message || res.error || t("本机服务没有响应。", "Local service did not respond."));
    }
    throw Error(t("加载超时。", "Loading timed out."));
  }
  async function location(dir) {
    const result = await call("list", {}, dir);
    if (!result.state) throw Error(t("无法读取目录。", "Could not read this directory."));
    return result.state;
  }
  function useCatalog(data) {
    if (data.projects) {
      generation++;
      items = data.projects;
      ready = true;
      problem = "";
      redraw();
    }
  }
  async function reloadCatalog() {
    if (fetching || !local()) return;
    fetching = true;
    const stamp = generation;
    try {
      const data = await call("catalog");
      if (stamp === generation && local()) useCatalog(data);
    } catch (e) {
      if (stamp === generation) problem = reason(e);
    } finally {
      fetching = false;
      redraw();
    }
  }
  function flush() {
    rows = shownRows();
    edit = -1;
  }
  function begin(index) {
    flush();
    if (index >= 0 && index < rows.length) {
      edit = index;
      alias.SetText(rows[index].name);
      description.SetText(rows[index].description);
    }
    redraw();
  }
  function focusPaths() {
    const stamp = epoch;
    task.delay(0.08, () => {
      if (stamp === epoch && pasting) pathsEditor.Focus();
    });
  }
  function dismiss() {
    if (draftKey && defaults) {
      drafts = drafts.filter((x) => x.key !== draftKey);
      const paths = pasting ? pathsEditor.Text() : "";
      if (dirty() || paths.trim()) {
        drafts.push({
          key: draftKey,
          scope,
          name: projectName.Text(),
          revision: defaults,
          rows: shownRows(),
          edit,
          paths
        });
        if (drafts.length > 20) drafts.shift();
      }
    }
    epoch++;
    busy = "";
    defaults = "";
    draftKey = "";
  }
  function close(back = true) {
    const restore = back && returnToList;
    returnToList = false;
    drafts = drafts.filter((x) => x.key !== draftKey);
    defaults = "";
    draftKey = "";
    epoch++;
    busy = "";
    Dialog.Close();
    if (restore)
      task.delay(0.08, () => {
        if (!Dialog.IsOpen(dialogID) && local()) openLibrary();
      });
  }
  async function discard() {
    if (!dirty() && !(pasting && pathsEditor.Text().trim())) return true;
    return Dialog.ConfirmAsync({
      title: t("放弃未保存的修改？", "Discard unsaved changes?"),
      body: t("已保存的项目和磁盘文件都不会受影响。", "Saved projects and files will remain unchanged."),
      confirmLabel: t("放弃修改", "Discard"),
      cancelLabel: t("继续编辑", "Keep editing"),
      destructive: true
    });
  }
  function populate(first = false) {
    edit = -1;
    warning = "";
    error = "";
    removed = void 0;
    move = false;
    pasting = false;
    pathsEditor.SetText("");
    showMore = false;
    const references = page?.local.entries ?? [];
    rows = scope === "project" ? (page?.project.entries || []).slice() : selected ? selected.folders.map(
      (r, i) => i ? { ...r, status: references[i - 1]?.status || "", active: references[i - 1]?.active } : r
    ) : directory ? [currentRow(directory, page?.project.entries || [])] : [];
    projectName.SetText(selected?.name || nativeName || leaf(directory));
    defaults = signature();
    if (first) {
      const draft = drafts.find((d) => d.key === draftKey);
      if (draft) {
        drafts = drafts.filter((d) => d.key !== draftKey);
        if (draft.scope !== scope) {
          scope = draft.scope;
          populate(false);
        }
        if (draft.revision === defaults) {
          rows = draft.rows;
          projectName.SetText(draft.name);
          begin(draft.edit);
          if (draft.paths) {
            pasting = true;
            pathsEditor.SetText(draft.paths);
            focusPaths();
          }
          warning = t("已恢复上次未保存的修改。", "Unsaved changes restored.");
        } else warning = t("项目已更新，未覆盖新内容。", "The project changed. The latest version is shown.");
      }
    }
    redraw();
  }
  async function open(dir = "", group, fromList = false, suggestedName = "") {
    if (!local() || Dialog.IsOpen(dialogID)) return;
    returnToList = fromList;
    const stamp = ++epoch;
    directory = dir;
    nativeName = suggestedName;
    selected = group;
    scope = "local";
    page = void 0;
    boundSession = Sessions.Routed()?.id || "";
    draftKey = group?.id || pathKey(dir) || "new";
    populate();
    busy = dir ? "load" : "";
    Dialog.Open(dialogID);
    try {
      if (dir) {
        const state = await location(dir);
        if (stamp !== epoch) return;
        if (group && state.group?.id !== group.id)
          throw Error(t("项目已更改，请刷新列表。", "Project changed. Refresh the list."));
        page = state;
        selected = state.group ?? void 0;
        directory = state.root;
        draftKey = selected?.id || pathKey(directory);
      }
      populate(true);
    } catch (e) {
      if (epoch === stamp) {
        if (group)
          warning = t(
            "主目录不可用。可更换主目录或移除本地项目。",
            "Primary folder unavailable. Choose another folder or remove the project."
          );
        else error = reason(e);
      }
    } finally {
      if (stamp === epoch) {
        busy = "";
        redraw();
      }
    }
  }
  async function switchTo(next) {
    const stamp = epoch;
    if (acting() || next === scope || !await discard() || stamp !== epoch) return;
    if (next === "project" && !page) return;
    scope = next;
    populate();
  }
  const emptyState = () => ({
    root: "",
    local: { entries: [] },
    project: { entries: [], reserved: [] },
    inherited: []
  });
  function add(paths) {
    if (!paths.length) return;
    if (paths.some(
      (p) => !(/^[A-Za-z]:[\\/]/.test(p) || /^\\\\[^?\\.]+\\[^\\]+/.test(p)) || /[\u0000\r\n]/.test(p)
    )) {
      error = t("请使用文件夹的完整路径，每行一条。", "Use one absolute folder path per line.");
      pasting = true;
      redraw();
      focusPaths();
      return;
    }
    const current2 = shownRows();
    const extra = incoming(paths, scope === "project" ? page : emptyState(), scope, current2);
    if (extra.length) {
      edit = -1;
      rows = current2.concat(extra);
      removed = void 0;
      if (scope === "local" && !projectName.Text().trim()) projectName.SetText(leaf(rows[0].path));
      if (scope === "project") begin(current2.length);
    }
    const skipped = paths.length - extra.length;
    if (skipped)
      warning = t("已跳过 " + skipped + " 个重复文件夹。", "Skipped " + skipped + " duplicate folders.");
    redraw();
  }
  function promote(i) {
    if (i <= 0 || scope !== "local" || acting()) return;
    flush();
    const [primary] = rows.splice(i, 1);
    rows.unshift(primary);
    error = "";
    warning = "";
    move = false;
    removed = void 0;
    redraw();
  }
  async function pick(index = -1) {
    if (acting()) return;
    const captured = epoch;
    busy = "pick";
    warning = "";
    error = "";
    redraw();
    try {
      if (index >= 0) {
        const selected2 = await Workspace.PickDirectoryAsync({
          title: t("更换源文件夹", "Replace source folder")
        });
        if (captured === epoch && selected2)
          rows[index] = { ...rows[index], path: selected2, status: "", active: true };
        return;
      }
      let picked;
      try {
        const res = await ctx.GetService("Process").RunAsync({
          program: "pwsh.exe",
          args: [
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-STA",
            "-WindowStyle",
            "Hidden",
            "-Command",
            pickerScript(zh())
          ],
          timeout: 300
        });
        if (res.ok) {
          const selected2 = JSON.parse(res.stdout.trim());
          if (Array.isArray(selected2) && selected2.every((p) => typeof p === "string")) picked = selected2;
        }
      } catch {
      }
      if (captured !== epoch) return;
      if (picked === void 0) {
        const selected2 = await Workspace.PickDirectoryAsync({ title: t("添加源文件夹", "Add source folder") });
        if (!selected2 || captured !== epoch) return;
        picked = [selected2];
        warning = t(
          "当前使用系统单选框。可继续添加，或点击「粘贴路径」一次添加多个目录。",
          "Single-folder picker in use. Add another or paste multiple paths."
        );
      }
      add(picked);
    } catch (e) {
      if (captured === epoch) error = reason(e);
    } finally {
      if (captured === epoch) {
        busy = "";
        redraw();
      }
    }
  }
  function paste() {
    const paths = pathsEditor.Text().split("\n").map((p) => p.trim()).filter(Boolean).map((p) => p.startsWith('"') && p.endsWith('"') ? p.slice(1, -1) : p);
    if (!paths.length) {
      error = t("请粘贴绝对路径，每行一条。", "Paste one absolute path per line.");
      redraw();
      return;
    }
    error = "";
    warning = "";
    pasting = false;
    add(paths);
    if (!pasting) pathsEditor.SetText("");
  }
  function remove(i) {
    if (scope === "local" && i === 0) return;
    flush();
    removed = { index: i, row: rows[i] };
    rows.splice(i, 1);
    error = "";
    warning = "";
    redraw();
  }
  function undo() {
    if (!removed) return;
    flush();
    rows.splice(removed.index, 0, removed.row);
    removed = void 0;
    redraw();
  }
  function canMove(list) {
    const s = Sessions.Routed();
    return scope === "local" && !!s && !s.busy && !s.parentId && boundSession === s.id && list.length > 1 && equal(s.directory, directory) && !equal(directory, list[0].path) && list.slice(1).some((r) => equal(r.path, directory));
  }
  function issues(list) {
    return errors(scope === "project" ? page : emptyState(), scope, list);
  }
  async function save() {
    if (acting() || pasting) return;
    const current2 = shownRows();
    const issue = issues(current2).findIndex(Boolean);
    if (issue >= 0) {
      begin(issue);
      error = t("请检查别名和目录。", "Check aliases and paths.");
      redraw();
      return;
    }
    const stamp = epoch;
    error = "";
    warning = "";
    busy = "save";
    redraw();
    let committed = false;
    try {
      if (scope === "project") {
        if (!page || !dirty()) return;
        if (!await Dialog.ConfirmAsync({
          title: t("写入项目配置？", "Update project configuration?"),
          body: t(
            "只更新下列文件中的 references。跨盘路径可能会随 Git 提交。",
            "Only references will change. Paths on other drives may be committed to Git."
          ) + "\n" + page.project.file,
          confirmLabel: t("写入配置", "Write configuration"),
          cancelLabel: t("取消", "Cancel")
        }))
          return;
        if (stamp !== epoch) return;
        const reply = await call(
          "save",
          { scope, root: page.root, revision: page.project.revision, entries: current2.map(rowData) },
          directory
        );
        if (stamp !== epoch) return;
        committed = true;
        page = reply.state;
        if (reply.warning) {
          scope = "local";
          populate();
          warning = tr(reply.warning);
          return;
        }
        Toast.Success(t("已更新项目共享引用", "Shared references updated"));
        close();
        return;
      }
      const name = projectName.Text().trim();
      if (!name || !current2.length) return;
      const primary = current2[0].path;
      const old = directory;
      const changing = !!old && !equal(primary, old);
      const newLocation = changing || !page;
      const state = newLocation ? await location(primary) : page;
      if (stamp !== epoch) return;
      if (state.group && state.group.id !== selected?.id)
        throw Error(t("此主目录已经属于其他项目。", "Another project already uses this primary folder."));
      const sessionID = move ? boundSession : "";
      if (sessionID) {
        if (!canMove(current2))
          throw Error(
            t(
              "当前会话状态已变化，请取消迁移或重新打开。",
              "Session changed. Uncheck the move option or reopen."
            )
          );
        if (!await Dialog.ConfirmAsync({
          title: t("同时移动当前会话？", "Move this session too?"),
          body: old + "\n→ " + primary + "\n\n" + t(
            "关联的子会话和部分自动化也可能跟随。目标项目使用自己的权限。",
            "Linked child sessions and some automations may follow. Destination permissions apply."
          ),
          confirmLabel: t("保存并移动", "Save and move"),
          cancelLabel: t("取消", "Cancel")
        }))
          return;
        if (stamp !== epoch || !canMove(current2)) return;
      }
      const result = await call(
        "put",
        {
          id: selected?.id || "",
          revision: selected?.revision || "",
          name,
          folders: current2.map(rowData)
        },
        primary
      );
      committed = true;
      useCatalog(result);
      const saved = result.group;
      const target = saved.folders[0].path;
      if (changing) await location(old).catch(() => void 0);
      if (stamp !== epoch) return;
      selected = saved;
      directory = target;
      draftKey = saved.id;
      page = void 0;
      populate();
      const latest = await location(target);
      if (stamp !== epoch) return;
      page = latest;
      if (latest.group?.revision !== saved.revision)
        throw Error(t("项目已在其他窗口更新。", "Project changed in another window."));
      populate();
      if (result.warning || latest.local.entries.some((r) => r.active === false)) {
        warning = tr(
          result.warning || t(
            "部分引用未生效，请检查目录和别名。",
            "Some references are inactive. Check folders and aliases."
          )
        );
        return;
      }
      if (sessionID) {
        if (Sessions.Routed()?.id !== sessionID)
          throw Error(t("活动会话已变化，未移动会话。", "Active session changed. No session was moved."));
        await call(
          "switchSession",
          { id: saved.id, revision: saved.revision, sessionID, from: old, to: target },
          old
        );
      }
      if (stamp !== epoch) return;
      Toast.Success(
        sessionID ? t("项目已保存，当前会话已移动", "Project saved and session moved") : t("本地项目已保存", "Local project saved"),
        name === leaf(target) ? name : name + "  ·  " + leaf(target)
      );
      close();
    } catch (e) {
      if (stamp === epoch) {
        if (committed) warning = t("项目已保存。", "Project saved. ") + reason(e);
        else error = reason(e);
      }
    } finally {
      if (stamp === epoch) {
        busy = "";
        redraw();
      }
    }
  }
  async function forget(group, fromEditor = false) {
    if (acting() || !await Dialog.ConfirmAsync({
      title: removeTitle() + " · " + group.name,
      body: t(
        "只移除本地项目和它管理的引用。磁盘文件、原有会话和项目共享配置都会保留。",
        "Remove the local project and its managed references only. Files, sessions and shared configuration will stay."
      ),
      confirmLabel: t("确认移除", "Remove"),
      cancelLabel: t("取消", "Cancel"),
      destructive: true
    }))
      return;
    busy = "forget";
    redraw();
    try {
      const result = await call("forget", { id: group.id, revision: group.revision });
      useCatalog(result);
      if (fromEditor) close();
      if (result.warning) Toast.Info(tr(result.warning));
      else Toast.Success(t("已移除本地项目", "Local project removed"), group.name);
    } catch (e) {
      Toast.Error(reason(e));
      await reloadCatalog();
    } finally {
      busy = "";
      redraw();
    }
  }
  async function start(group) {
    if (opening || !local()) return;
    opening = true;
    try {
      const state = await location(group.folders[0].path);
      if (!local()) return;
      if (state.group?.revision !== group.revision) {
        await reloadCatalog();
        throw Error(t("列表已更新，请重新选择。", "The list changed. Select the project again."));
      }
      if (state.rootStatus) throw Error(tr(state.rootStatus));
      if (Dialog.IsOpen(libraryID)) Dialog.Close();
      Layout.OpenDraft({ directory: state.root, serverKey: "local" });
    } catch (e) {
      Toast.Error(t("无法打开主目录", "Cannot open primary folder"), reason(e));
    } finally {
      opening = false;
    }
  }
  const newSession = () => t("新建会话", "New session");
  function openLibrary() {
    if (!local()) return;
    void reloadCatalog();
    Dialog.Open(libraryID);
  }
  function editProject(dir = "", g, suggestedName = "") {
    const fromList = Dialog.IsOpen(libraryID);
    if (fromList) {
      Dialog.Close();
      task.defer(() => open(dir, g, true, suggestedName));
    } else return open(dir, g, false, suggestedName);
  }
  async function more(g, key) {
    const choice = await Menu.OpenAsync({
      anchorKey: key,
      label: g.name,
      side: "bottom",
      align: "end",
      minWidth: 192,
      items: [
        { id: "start", title: newSession(), icon: "plus" },
        { id: "settings", title: settings(), icon: "settings-gear" },
        { id: "reveal", title: t("打开主文件夹", "Show primary folder"), icon: "folder" },
        { kind: "separator" },
        { id: "remove", title: removeTitle(), danger: true, icon: "trash" }
      ]
    });
    if (!local()) return;
    if (choice === "start") return start(g);
    if (choice === "settings") return editProject(g.folders[0].path, g);
    if (choice === "reveal") return System.Reveal(g.folders[0].path);
    if (choice === "remove") return forget(g);
  }
  const button = (text, fn, opts = {}) => ui.button({
    text,
    size: "small",
    variant: "ghost",
    disabled: acting(),
    onPress: fn,
    ...opts
  });
  const tool = (icon, label, fn, key) => ui.iconButton({
    key,
    icon,
    label,
    help: label,
    size: "small",
    variant: "ghost-muted",
    disabled: acting(),
    onPress: fn
  });
  const small = (text, props = {}) => ui.text(text, { size: 12, color: "text-weak", ...props });
  const primaryBadge = () => ui.row(
    { h: 24, align: "center", px: 9, radius: 8, border: "border-base", borderWidth: 1, fill: "surface-1" },
    [small(t("主要", "Primary"), { weight: "medium", color: "text-base" })]
  );
  const homeAction = (label, action, key) => button(problem ? t("重试", "Retry") : label, problem ? reloadCatalog : action, {
    key,
    variant: "neutral",
    disabled: acting() || !ready && !problem
  });
  const rowHeight = 32;
  const homeRows = 5;
  let folderScroll;
  function homeFolders(count, renderRow, revision = "") {
    if (count <= homeRows) {
      folderScroll = void 0;
      return ui.col(
        { w: "full", gap: 0 },
        Array.from({ length: count }, (_, i) => renderRow(i))
      );
    }
    if (folderScroll?.revision !== revision) folderScroll = { revision, first: 0, hover: false, wheel: 0 };
    const state = folderScroll;
    const height = homeRows * rowHeight;
    const thumb = Math.max(24, Math.round(height * homeRows / count));
    const travel = height - thumb;
    const last = count - homeRows;
    const top = state.drag?.top ?? state.first / last * travel;
    const scrollTo = (position) => {
      const first = Math.max(0, Math.min(last, Math.round(position)));
      if (first === state.first) return;
      state.target = first < state.first ? first : first + homeRows - 1;
      state.first = first;
    };
    const drag = (e) => {
      const y = e.y ?? 0;
      if (e.phase === "down") {
        const inside = y >= top && y <= top + thumb;
        state.drag = { grab: inside ? y - top : thumb / 2, top };
        state.wheel = 0;
      }
      if (!state.drag) return;
      const next = Math.max(0, Math.min(travel, y - state.drag.grab));
      if (!e.cancelled && next !== state.drag.top) {
        state.drag.top = next;
        scrollTo(next / travel * last);
      }
      if (e.phase === "up" || e.cancelled) state.drag = void 0;
      redraw();
    };
    const rail = "canvas" in ui && typeof ui.canvas === "function" ? ui.canvas : ui.box;
    const wheel = (e) => {
      if (!e.dy || state.drag) return;
      state.wheel -= e.dy;
      const rows2 = Math.round(state.wheel / rowHeight);
      if (!rows2) return;
      state.wheel -= rows2 * rowHeight;
      scrollTo(state.first + rows2);
      redraw();
    };
    return ui.row({ w: "full", h: height, gap: 0 }, [
      ui.virtualList({
        key: "ocf-home-scroll-" + revision,
        w: "full",
        h: height,
        estimatedRowHeight: rowHeight,
        version: zh() ? "zh" : "en",
        count,
        renderRow,
        scrollToIndex: state.target,
        onScroll: (e) => {
          const first = Math.max(0, Math.min(last, (e.y ?? 0) / rowHeight));
          if (state.first === first && state.target === void 0) return;
          state.first = first;
          state.target = void 0;
          redraw();
        }
      }),
      // The hit area is wider than the visible rail.
      rail(
        {
          key: "ocf-home-track",
          pin: { top: 0, right: 0 },
          w: 16,
          h: height,
          onScroll: wheel
        },
        [
          ui.box(
            {
              key: "ocf-home-rail",
              w: 16,
              h: height,
              onDrag: drag,
              onHover: (e) => {
                state.hover = !!e.entered;
                if (!state.hover) state.wheel = 0;
                redraw();
              }
            },
            [
              ui.box({ pin: { right: 4, top: 0 }, w: 6, h: height, radius: 3, fill: "surface-2" }),
              ui.box({
                key: "ocf-home-thumb",
                pin: { right: 4, top },
                w: 6,
                h: thumb,
                radius: 3,
                fill: state.hover || state.drag ? "icon-weak" : "icon-weaker"
              })
            ]
          )
        ]
      )
    ]);
  }
  function homeSelection(dir) {
    const primary = groupFor(dir);
    const related = primary ? [] : items.filter((g) => g.folders.slice(1).some((r) => equal(r.path, dir)));
    const group = primary ?? (related.length === 1 ? related[0] : void 0);
    const folders = group ? group.folders.map((r) => r.path) : [dir];
    const projects = !group && Server.Resource("/api/project", generation, false, { server: "local" }).json;
    const native = Array.isArray(projects) ? projects.find((p) => typeof p?.canonical === "string" && equal(p.canonical, dir)) : void 0;
    const key = "ocf-home-manage";
    async function manage() {
      if (group) return editProject(group.folders[0].path, group);
      if (related.length > 1) {
        const choice = await Menu.OpenAsync({
          anchorKey: key,
          label: t("选择要管理的项目", "Choose a project to manage"),
          side: "bottom",
          align: "end",
          minWidth: 192,
          items: [
            ...related.map((g) => ({ id: g.id, title: g.name, detail: leaf(g.folders[0].path) })),
            { kind: "separator" },
            { id: "new", title: t("以此目录新建", "Use as primary") }
          ]
        });
        if (!local()) return;
        const target = related.find((g) => g.id === choice);
        if (target) return editProject(target.folders[0].path, target);
        if (choice !== "new") return;
      }
      return editProject(dir, void 0, native?.name?.trim() || leaf(dir));
    }
    const names = folders.map(leaf);
    const seen = /* @__PURE__ */ new Set();
    const duplicates = /* @__PURE__ */ new Set();
    for (const name of names) {
      const normalized = name.toLowerCase();
      if (seen.has(normalized)) duplicates.add(normalized);
      seen.add(normalized);
    }
    const renderRow = (i) => {
      const path = folders[i];
      const duplicate = duplicates.has(names[i].toLowerCase());
      return ui.row(
        {
          key: "ocf-home-folder-" + i,
          w: "full",
          h: rowHeight,
          gap: 8,
          pl: 8,
          pr: folders.length > homeRows ? 20 : 8,
          align: "center",
          help: path
        },
        [
          ui.icon("folder", { size: 16, color: "icon-base" }),
          ui.text(duplicate ? short(path, 58) : names[i], {
            size: 13,
            weight: "medium",
            color: "text-strong",
            shrink: true,
            truncate: true,
            help: path
          }),
          i === 0 && (related.length > 1 ? ui.badge({ text: t("引用", "Reference") }) : primaryBadge())
        ]
      );
    };
    return ui.col({ key: "ocf-home-current", w: "full", gap: 6 }, [
      ui.row({ w: "full", align: "center", gap: 8 }, [
        ui.text(t("源文件夹（" + folders.length + "）", "Source folders (" + folders.length + ")"), {
          size: 14,
          weight: "semibold",
          color: "text-strong"
        }),
        ui.spacer({ grow: 1 }),
        homeAction(t("管理", "Manage"), manage, key)
      ]),
      !!problem && small(problem, { wrap: true, maxLines: 2, color: "status-danger-strong" }),
      homeFolders(folders.length, renderRow, group?.revision)
    ]);
  }
  function projectList(place, dir) {
    const sidebar = place === "side";
    const hide = collapsed && sidebar;
    const empty = place !== "home" && !hide && ready && !problem && !items.length;
    const create = () => editProject();
    const key = "ocf-new-" + place;
    return ui.col({ key: "ocf-list-" + place, w: "full", gap: 4 }, [
      ui.row({ w: "full", align: "center", gap: 2 }, [
        sidebar ? button(
          heading(),
          () => {
            collapsed = !collapsed;
            redraw();
          },
          { variant: "ghost-muted", icon: hide ? "chevron-right" : "chevron-down" }
        ) : ui.text(heading(), { size: 14, weight: "semibold", color: "text-strong" }),
        ui.spacer({ grow: 1 }),
        place !== "home" && !empty && tool("refresh", t("刷新本地项目", "Refresh local projects"), reloadCatalog),
        place === "home" ? homeAction(newTitle(), create, key) : !empty && tool("plus", newTitle(), create, key)
      ]),
      !hide && !!problem && small(problem, { wrap: true, maxLines: 2, color: "status-danger-strong" }),
      empty && button(newTitle(), create, { key, icon: "plus", variant: "neutral" }),
      !hide && items.length > 0 && ui.col(
        { w: "full", gap: 2, maxH: sidebar ? 178 : place === "home" ? 188 : 360, scrollY: true },
        items.map((g) => {
          const primary = g.folders[0].path;
          const key2 = "ocf-more-" + place + "-" + g.id;
          const active = dir && equal(dir, primary);
          return ui.row(
            {
              key: "ocf-" + place + "-" + g.id,
              w: "full",
              h: 32,
              px: 4,
              gap: 4,
              align: "center",
              fill: active ? "surface-selected" : void 0,
              hover: "surface-hover",
              radius: 7
            },
            [
              ui.row(
                {
                  role: "button",
                  label: g.name,
                  help: primary,
                  focusable: true,
                  cursor: "pointer",
                  grow: 1,
                  minW: 0,
                  h: 30,
                  pl: 4,
                  align: "center",
                  gap: 8,
                  onPress: () => start(g)
                },
                [
                  ui.icon("folder", { size: 15, color: "icon-base" }),
                  ui.text(g.name, {
                    size: 13,
                    weight: active ? "semibold" : "regular",
                    shrink: true,
                    truncate: true,
                    color: "text-strong"
                  }),
                  !sidebar && small(leaf(primary), { shrink: true, truncate: true })
                ]
              ),
              tool(
                "outline-dots",
                zh() ? g.name + " 的更多操作" : "More actions for " + g.name,
                () => more(g, key2),
                key2
              )
            ]
          );
        })
      )
    ]);
  }
  function rowView(row2, i, problem2) {
    const main = scope === "local" && i === 0;
    const expanded = i === edit;
    const issue = problem2 || row2.status || (row2.active === false ? t("引用未生效，请检查别名。", "Inactive reference. Check the alias.") : "");
    const toggle = () => begin(expanded ? -1 : i);
    return ui.col(
      {
        key: "ocf-ref-" + i,
        w: "full",
        gap: 8,
        px: 10,
        py: 7,
        fill: expanded ? "surface-1" : void 0,
        radius: 6,
        hoverGroup: true
      },
      [
        ui.row({ w: "full", align: "center", gap: 8 }, [
          ui.row(
            {
              grow: 1,
              minW: 0,
              align: "center",
              gap: 8,
              help: row2.path,
              role: "button",
              label: leaf(row2.path),
              cursor: "pointer",
              onPress: toggle,
              disabled: acting(),
              focusable: true,
              h: 28
            },
            [
              ui.icon("folder", { size: 16, color: "icon-base" }),
              ui.text(leaf(row2.path), {
                size: 14,
                shrink: true,
                truncate: true,
                color: "text-strong",
                weight: main ? "semibold" : "regular"
              }),
              row2.hidden && !main && ui.badge({ text: t("隐藏", "Hidden") }),
              !main && row2.name !== leaf(row2.path) && small("@" + row2.name, { maxW: 125, truncate: true })
            ]
          ),
          main && primaryBadge(),
          !main && scope === "local" && ui.row({ revealOnHover: !expanded }, [
            button(t("设为主要", "Set as primary"), () => promote(i), {
              help: t("用这个文件夹启动新会话", "Start new sessions here")
            })
          ]),
          tool("arrow-up-right", t("在文件管理器中显示", "Show in Explorer"), () => System.Reveal(row2.path)),
          !main && tool("close", t("移除引用", "Remove reference"), () => remove(i))
        ]),
        expanded && ui.col({ w: "full", gap: 8, px: 4, pb: 5 }, [
          small(short(row2.path, 78), { help: row2.path, truncate: true, dir: "ltr" }),
          ui.row({ w: "full", gap: 10 }, [
            ui.col({ w: "32%", gap: 4 }, [
              small(t("别名", "Alias")),
              ui.field({
                key: "alias",
                editor: alias,
                label: t("别名", "Alias"),
                w: "full",
                placeholder: t("例如 web", "e.g. web"),
                invalid: !!problem2,
                disabled: acting()
              })
            ]),
            ui.col({ grow: 1, minW: 0, gap: 4 }, [
              small(t("用途说明", "Description")),
              ui.field({
                key: "description",
                editor: description,
                label: t("用途说明", "Description"),
                w: "full",
                placeholder: t("可选，告诉 AI 何时查看此目录", "Optional guidance for the agent"),
                disabled: acting()
              })
            ])
          ]),
          ui.row({ w: "full", align: "center", justify: "between" }, [
            main ? small(
              t(
                "切换主要目录后会沿用此别名。",
                "This alias is used when another folder becomes primary."
              ),
              { shrink: true, wrap: true }
            ) : ui.checkbox({
              text: t("在 @ 列表中显示", "Show in @ mentions"),
              checked: !row2.hidden,
              disabled: acting(),
              onChange: () => {
                rows[i] = { ...rows[i], hidden: !rows[i].hidden };
                redraw();
              }
            }),
            button(t("更换文件夹", "Replace folder"), () => pick(i), { variant: "neutral" })
          ])
        ]),
        !!issue && small(tr(issue), { color: "status-danger-strong", wrap: true })
      ]
    );
  }
  function render() {
    const current2 = shownRows(), problems = issues(current2), shared = scope === "project";
    const blocked = shared && (!page || !!page.project.error);
    const canAdd = !blocked && !acting() && !pasting;
    const failure = error || (shared ? page?.project.error : "") || "";
    const others = page?.inherited || [];
    const swap = !shared && !!directory && !!current2.length && !equal(directory, current2[0].path);
    const saveEnabled = canAdd && (shared ? dirty() : !!current2.length && !!projectName.Text().trim() && (!selected || dirty()));
    const label = shared ? t("项目共享引用", "Shared references") : selected ? t("编辑项目", "Edit project") : directory ? settings() : newTitle();
    const importable = page?.project.entries.filter((r) => !current2.some((x) => equal(x.path, r.path))) || [];
    return ui.col({ w: "full", h: "full", pad: 18, gap: 12 }, [
      ui.row({ w: "full", align: "center", justify: "between" }, [
        ui.text(label, { size: 17, weight: "semibold", color: "text-strong" }),
        tool("close", t("关闭", "Close"), async () => {
          if (await discard()) close();
        })
      ]),
      shared ? small(short(directory, 76), { help: directory, truncate: true }) : ui.field({
        key: "project_name",
        label: t("项目名称", "Project name"),
        editor: projectName,
        icon: "folder",
        w: "full",
        size: "large",
        placeholder: t("项目名称", "Project name"),
        disabled: acting()
      }),
      ui.row({ w: "full", align: "center", gap: 5 }, [
        ui.text(
          (shared ? t("共享文件夹", "Shared folders") : t("源文件夹", "Source folders")) + "  " + current2.length,
          { size: 13, weight: "semibold", color: "text-strong" }
        ),
        ui.spacer({ grow: 1 }),
        !!directory && tool("refresh", t("刷新", "Refresh"), async () => {
          if (!await discard()) return;
          const g = selected, d = directory;
          const back = returnToList, suggestedName = nativeName;
          close(false);
          task.defer(() => open(d, g, back, suggestedName));
        }),
        button(
          t("粘贴路径", "Paste paths"),
          () => {
            flush();
            pasting = true;
            warning = "";
            error = "";
            redraw();
            focusPaths();
          },
          { disabled: !canAdd }
        ),
        button(t("添加文件夹", "Add folders"), () => pick(), {
          icon: "plus",
          variant: "neutral",
          disabled: !canAdd,
          loading: busy === "pick"
        })
      ]),
      !!failure && small(tr(failure), { color: "status-danger-strong", wrap: true, maxLines: 3 }),
      !!warning && small(warning, { color: "status-warning", wrap: true, maxLines: 3 }),
      !!removed && ui.row(
        { w: "full", align: "center", justify: "between", px: 8, py: 3, radius: 6, fill: "surface-1" },
        [
          small(t("已从列表移除 ", "Removed from list · ") + leaf(removed.row.path), {
            shrink: true,
            truncate: true
          }),
          button(t("撤销", "Undo"), undo)
        ]
      ),
      ui.col(
        {
          key: "items-" + scope,
          w: "full",
          grow: 1,
          minH: 0,
          shrink: true,
          scrollY: true,
          border: "border-weak",
          borderWidth: 1,
          radius: 9,
          pad: 5
        },
        [
          busy === "load" && small(t("正在读取项目…", "Reading project…")),
          pasting && ui.col({ gap: 8, w: "full", fill: "surface-1", pad: 12, radius: 8 }, [
            small(
              t(
                "请输入完整路径，每行一条。支持从资源管理器复制的带引号路径。",
                "Paste one absolute path per line. Quoted paths from Explorer are supported."
              ),
              { wrap: true }
            ),
            ui.field({
              editor: pathsEditor,
              key: "paths",
              label: t("文件夹路径", "Folder paths"),
              w: "full",
              h: 94,
              multiline: true,
              placeholder: "D:\\projects\\frontend"
            }),
            ui.row({ gap: 6, w: "full", justify: "end" }, [
              button(t("返回", "Back"), () => {
                pasting = false;
                error = "";
                pathsEditor.SetText("");
                redraw();
              }),
              button(t("加入列表", "Add to list"), paste, { variant: "neutral" })
            ])
          ]),
          !current2.length && !pasting && !busy && ui.col({ w: "full", align: "center", gap: 12, py: 54 }, [
            ui.icon("folder-add-left", { size: 28, color: "icon-base" }),
            ui.text(t("添加文件夹开始使用", "Add folders to get started"), { size: 14, weight: "medium" }),
            small(
              shared ? t("共享引用会写入项目配置。", "Shared references are written to project configuration.") : t(
                "第一个文件夹默认为主要，可随时切换。",
                "The first folder starts as primary. You can switch it later."
              )
            )
          ]),
          ...current2.map(
            (r, i) => ui.col({ w: "full" }, [
              i > 0 && ui.divider({ color: "border-weak" }),
              rowView(r, i, problems[i])
            ])
          )
        ]
      ),
      shared ? small(t("保存前将确认写入的配置文件。", "You will confirm the configuration file before saving."), {
        wrap: true
      }) : swap ? ui.col({ w: "full", gap: 6 }, [
        small(t("新会话将从此目录开始 · ", "New sessions will start in ") + leaf(current2[0].path), {
          color: "text-strong",
          help: current2[0].path,
          truncate: true
        }),
        canMove(current2) && ui.checkbox({
          text: t("同时将当前会话移到新主目录", "Also move this session to the new primary folder"),
          checked: move,
          disabled: acting(),
          onChange: () => {
            move = !move;
            redraw();
          }
        })
      ]) : small(
        t(
          "仅保存在本机。点击文件夹名称可编辑别名和用途。",
          "Saved locally. Click a folder name to edit its alias and description."
        )
      ),
      !shared && showMore && !!page && ui.col({ w: "full", gap: 5 }, [
        ui.row({ align: "center", gap: 6 }, [
          button(t("项目共享", "Shared references"), () => switchTo("project"), { variant: "neutral" }),
          !!importable.length && button(t("导入共享目录", "Import shared folders"), () => {
            flush();
            rows = rows.concat(importable.map(rowData));
            showMore = false;
            redraw();
          }),
          !!others.length && small(t("其他只读引用 · ", "Other read-only references · ") + others.length, {
            help: others.map((x) => "@" + x.name + "   " + x.path).join("\n")
          })
        ])
      ]),
      ui.divider(),
      ui.row({ w: "full", align: "center", gap: 5 }, [
        !shared && !!selected && button(removeTitle(), () => forget(selected, true), { variant: "danger" }),
        !!page && button(
          shared ? t("返回项目", "Back to project") : t("高级设置", "Advanced"),
          () => {
            if (shared) return switchTo("local");
            showMore = !showMore;
            redraw();
          },
          { variant: "ghost-muted" }
        ),
        ui.spacer({ grow: 1 }),
        button(
          t("取消", "Cancel"),
          async () => {
            if (await discard()) close();
          },
          { size: "normal" }
        ),
        button(t("保存", "Save"), save, {
          variant: "contrast",
          size: "normal",
          loading: busy === "save",
          disabled: !saveEnabled
        })
      ])
    ]);
  }
  ctx.AddDialog({
    id: dialogID,
    title: settings(),
    size: "large",
    onDismiss: dismiss,
    render: (view) => view.Memo(
      "folders-page",
      [
        changed.Version(),
        pathsEditor.Version(),
        alias.Version(),
        description.Version(),
        projectName.Version(),
        Sessions.Routed()?.busy
      ].join("-"),
      render
    )
  });
  ctx.AddDialog({
    id: libraryID,
    title: heading(),
    size: "tall",
    render: () => ui.col({ w: "full", gap: 12, pad: 16 }, [
      projectList("library", current()),
      button(t("关闭", "Close"), () => Dialog.Close())
    ])
  });
  ctx.AddCommand({
    id: "manage",
    title: settings(),
    group: t("项目", "Projects"),
    section: "session",
    keywords: "folders references 本地项目 源文件夹 目录",
    slash: { name: "folders" },
    description: t("管理主文件夹和引用", "Manage the primary folder and references"),
    enabled: local,
    run: () => current() ? open(current(), groupFor(current())) : openLibrary()
  });
  ctx.AddSlot({
    id: "side-projects",
    at: "sidebar.section",
    render: (_view, props) => local() ? projectList("side", props.directory || "") : null
  });
  ctx.AddSlot({
    id: "home-projects",
    at: "home.main",
    render: (_view, props) => local() ? props.directory ? homeSelection(props.directory) : projectList("home", "") : null
  });
  ctx.AddSlot({
    id: "draft-projects",
    at: "new-session.composer.after",
    render: (_view, props) => {
      if (!local()) return null;
      const dir = props.directory || current();
      const g = dir && groupFor(dir);
      return ui.row({ w: "full", align: "center", gap: 6 }, [
        button(heading(), openLibrary, { icon: "folder", variant: "ghost-muted" }),
        !!dir && button(
          g ? g.name + "  ·  " + settings() : t("管理当前文件夹", "Manage current folder"),
          () => open(dir, g || void 0),
          { variant: "ghost-muted" }
        )
      ]);
    }
  });
  ctx.AddSlot({
    id: "location",
    at: "session.location.menu",
    render: (_view, props) => local() && props.directory ? button(settings(), () => open(props.directory, groupFor(props.directory)), { icon: "folder" }) : null
  });
  Server.Connected.Connect((connected) => {
    if (connected) void reloadCatalog();
  });
  Servers.Changed.Connect(() => {
    if (!ready && local()) void reloadCatalog();
  });
  task.defer(() => reloadCatalog());
});
