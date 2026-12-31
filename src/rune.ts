import plugin = require('@opencode/plugin')
import ui = require('@opencode/ui')
import { ID, rowData, suggest } from './contract.mjs'
import { incoming, errors } from './rows.mjs'
import { translate } from './messages.mjs'

type Row = {
  name: string
  path: string
  description: string
  hidden: boolean
  status?: string
  active?: boolean
  git?: boolean
}
type Group = { id: string; revision: string; name: string; folders: Row[] }
type Scope = 'local' | 'project'
type State = {
  root: string
  rootStatus?: string
  local: { entries: Row[] }
  group?: Group | null
  project: { entries: Row[]; revision: string; error: string; reserved: string[]; file: string }
  inherited: Row[]
}
type Draft = {
  name: string
  revision: string
  rows: Row[]
  edit: number
  paths: string
  scope: Scope
  key: string
}
type Reply = {
  ok: boolean
  error?: string
  warning?: string
  state?: State
  projects?: Group[]
  group?: Group
}
type Method = 'catalog' | 'list' | 'put' | 'forget' | 'save' | 'switchSession'
const leaf = (s: string) => {
  const path = s.replace(/[\\/]+$/, '')
  return path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1) || s
}
const short = (s: string, n = 48) => (s.length <= n ? s : s.slice(0, 10) + '…' + s.slice(11 - n))
const pathKey = (s: string) => s.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase()
const equal = (a: string, b: string) => pathKey(a) === pathKey(b)
const currentRow = (root: string, known: Row[]): Row => ({
  path: root,
  name: suggest(root, new Set(known.map((x) => x.name.toLowerCase()))),
  description: '',
  hidden: false,
})
const dialogID = 'manager',
  libraryID = 'projects'
// The 1.21 and 1.22 directory pickers are single-select only. A fixed Windows
// dialog lets users select siblings in one go. No path or prompt enters the command.
function pickerScript(zh: boolean) {
  return [
    "$ErrorActionPreference='Stop'",
    '[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)',
    'Add-Type -AssemblyName PresentationFramework',
    '$d=[Microsoft.Win32.OpenFolderDialog]::new()',
    '$d.Multiselect=$true',
    zh
      ? "$d.Title='添加源文件夹（按住 Ctrl 可多选）'"
      : "$d.Title='Add source folders (Ctrl to select multiple)'",
    "if($d.ShowDialog() -eq $true){ConvertTo-Json -Compress -InputObject @($d.FolderNames)}else{'[]'}",
  ].join('; ')
}

export = plugin.defineWindow((ctx) => {
  const Server = ctx.GetService('Server'),
    Servers = ctx.GetService('Servers')
  const Sessions = ctx.GetService('Sessions'),
    Composer = ctx.GetService('Composer')
  const Workspace = ctx.GetService('Workspace'),
    Layout = ctx.GetService('Layout')
  const System = ctx.GetService('System'),
    Menu = ctx.GetService('Menu')
  const Toast = ctx.GetService('Toast'),
    Dialog = ctx.GetService('Dialog'),
    i18n = ctx.GetService('I18n')
  const changed = ctx.CreateSignal()
  const redraw = () => changed.Fire()
  const zh = () => i18n.Locale().id.startsWith('zh') || i18n.Locale().tag.toLowerCase().startsWith('zh')
  const t = (cn: string, en: string) => (zh() ? cn : en)
  const tr = (message: string) => (zh() ? message : translate(message))
  const reason = (e: any) =>
    e?.message ? tr(e.message) : t('请检查本机服务。', 'Check the local OpenCode service.')
  const local = () => Servers.Current() === 'local' && Server.IsLocal()
  const current = () => Sessions.Routed()?.directory || (Composer.Active() ? Composer.Directory() : '')
  const heading = () => t('本地项目', 'Local projects')
  const settings = () => t('本地项目设置', 'Local project settings')
  const newTitle = () => t('新建本地项目', 'New local project')
  const removeTitle = () => t('移除本地项目', 'Remove local project')
  const projectName = ctx.CreateEditor(''),
    alias = ctx.CreateEditor(''),
    description = ctx.CreateEditor(''),
    pathsEditor = ctx.CreateEditor('')
  for (const e of [projectName, alias, description, pathsEditor]) e.Changed.Connect(redraw)
  i18n.Changed.Connect(redraw)
  let items: Group[] = []
  let ready = false,
    fetching = false,
    opening = false,
    collapsed = false,
    problem = ''
  let epoch = 0,
    generation = 0
  let page: State | undefined
  let selected: Group | undefined
  let scope: Scope = 'local',
    directory = '',
    nativeName = '',
    warning = '',
    error = '',
    busy = ''
  let rows: Row[] = [],
    edit = -1,
    removed: { index: number; row: Row } | undefined
  let pasting = false,
    move = false,
    defaults = '',
    boundSession = '',
    draftKey = '',
    showMore = false
  let drafts: Draft[] = []
  let returnToList = false
  const shownRows = (): Row[] =>
    rows.map((r, i) => (i === edit ? { ...r, name: alias.Text(), description: description.Text() } : r))
  const signature = () =>
    JSON.stringify([scope === 'local' ? projectName.Text() : '', shownRows().map(rowData)])
  const dirty = () => defaults !== signature()
  const groupFor = (dir: string) => items.find((g) => equal(g.folders[0].path, dir))
  const acting = () => busy !== '' || !local()
  async function call(method: Method, input: object = {}, dir = ''): Promise<Reply> {
    const opts: ServerRequestOptions = { server: 'local', timeout: 35 }
    if (dir) opts.directory = dir
    for (let n = 0; n < 6; n++) {
      if (!local()) throw Error(t('请选择内置本机服务。', 'Select the built-in local server.'))
      const res = await Server.RpcAsync(ID, method, input, opts)
      if (res.ok && res.json?.output) {
        const result = res.json.output as Reply
        if (!result.ok) throw Error(result.error || t('操作失败。', 'Operation failed.'))
        return result
      }
      if ((method === 'list' || method === 'catalog') && res.json?.type === 'rpc.unavailable' && n < 5) {
        await task.wait([0.1, 0.2, 0.4, 0.8, 1.4][n])
        continue
      }
      if (res.json?.type === 'rpc.unavailable')
        throw Error(t('插件尚未就绪，请刷新或执行 /reload。', 'Plugin unavailable. Refresh or run /reload.'))
      throw Error(res.json?.message || res.error || t('本机服务没有响应。', 'Local service did not respond.'))
    }
    throw Error(t('加载超时。', 'Loading timed out.'))
  }
  async function location(dir: string): Promise<State> {
    const result = await call('list', {}, dir)
    if (!result.state) throw Error(t('无法读取目录。', 'Could not read this directory.'))
    return result.state
  }
  function useCatalog(data: Reply) {
    if (data.projects) {
      generation++
      items = data.projects
      ready = true
      problem = ''
      redraw()
    }
  }
  async function reloadCatalog() {
    if (fetching || !local()) return
    fetching = true
    const stamp = generation
    try {
      const data = await call('catalog')
      if (stamp === generation && local()) useCatalog(data)
    } catch (e) {
      if (stamp === generation) problem = reason(e)
    } finally {
      fetching = false
      redraw()
    }
  }
  function flush() {
    rows = shownRows()
    edit = -1
  }
  function begin(index: number) {
    flush()
    if (index >= 0 && index < rows.length) {
      edit = index
      alias.SetText(rows[index].name)
      description.SetText(rows[index].description)
    }
    redraw()
  }
  function focusPaths() {
    const stamp = epoch
    task.delay(0.08, () => {
      if (stamp === epoch && pasting) pathsEditor.Focus()
    })
  }
  function dismiss() {
    if (draftKey && defaults) {
      drafts = drafts.filter((x) => x.key !== draftKey)
      const paths = pasting ? pathsEditor.Text() : ''
      if (dirty() || paths.trim()) {
        drafts.push({
          key: draftKey,
          scope,
          name: projectName.Text(),
          revision: defaults,
          rows: shownRows(),
          edit,
          paths,
        })
        if (drafts.length > 20) drafts.shift()
      }
    }
    epoch++
    busy = ''
    defaults = ''
    draftKey = ''
  }
  function close(back = true) {
    const restore = back && returnToList
    returnToList = false
    drafts = drafts.filter((x) => x.key !== draftKey)
    defaults = ''
    draftKey = ''
    epoch++
    busy = ''
    Dialog.Close()
    if (restore)
      task.delay(0.08, () => {
        if (!Dialog.IsOpen(dialogID) && local()) openLibrary()
      })
  }
  async function discard() {
    if (!dirty() && !(pasting && pathsEditor.Text().trim())) return true
    return Dialog.ConfirmAsync({
      title: t('放弃未保存的修改？', 'Discard unsaved changes?'),
      body: t('已保存的项目和磁盘文件都不会受影响。', 'Saved projects and files will remain unchanged.'),
      confirmLabel: t('放弃修改', 'Discard'),
      cancelLabel: t('继续编辑', 'Keep editing'),
      destructive: true,
    })
  }
  function populate(first = false) {
    edit = -1
    warning = ''
    error = ''
    removed = undefined
    move = false
    pasting = false
    pathsEditor.SetText('')
    showMore = false
    const references = page?.local.entries ?? []
    rows =
      scope === 'project'
        ? (page?.project.entries || []).slice()
        : selected
          ? selected.folders.map((r, i) =>
              i ? { ...r, status: references[i - 1]?.status || '', active: references[i - 1]?.active } : r,
            )
          : directory
            ? [currentRow(directory, page?.project.entries || [])]
            : []
    projectName.SetText(selected?.name || nativeName || leaf(directory))
    defaults = signature()
    if (first) {
      const draft = drafts.find((d) => d.key === draftKey)
      if (draft) {
        drafts = drafts.filter((d) => d.key !== draftKey)
        if (draft.scope !== scope) {
          scope = draft.scope
          populate(false)
        }
        if (draft.revision === defaults) {
          rows = draft.rows
          projectName.SetText(draft.name)
          begin(draft.edit)
          if (draft.paths) {
            pasting = true
            pathsEditor.SetText(draft.paths)
            focusPaths()
          }
          warning = t('已恢复上次未保存的修改。', 'Unsaved changes restored.')
        } else warning = t('项目已更新，未覆盖新内容。', 'The project changed. The latest version is shown.')
      }
    }
    redraw()
  }
  async function open(dir = '', group?: Group, fromList = false, suggestedName = '') {
    if (!local() || Dialog.IsOpen(dialogID)) return
    returnToList = fromList
    const stamp = ++epoch
    directory = dir
    nativeName = suggestedName
    selected = group
    scope = 'local'
    page = undefined
    boundSession = Sessions.Routed()?.id || ''
    draftKey = group?.id || pathKey(dir) || 'new'
    populate()
    busy = dir ? 'load' : ''
    Dialog.Open(dialogID)
    try {
      if (dir) {
        const state = await location(dir)
        if (stamp !== epoch) return
        if (group && state.group?.id !== group.id)
          throw Error(t('项目已更改，请刷新列表。', 'Project changed. Refresh the list.'))
        page = state
        selected = state.group ?? undefined
        directory = state.root
        draftKey = selected?.id || pathKey(directory)
      }
      populate(true)
    } catch (e) {
      if (epoch === stamp) {
        if (group)
          warning = t(
            '主目录不可用。可更换主目录或移除本地项目。',
            'Primary folder unavailable. Choose another folder or remove the project.',
          )
        else error = reason(e)
      }
    } finally {
      if (stamp === epoch) {
        busy = ''
        redraw()
      }
    }
  }
  async function switchTo(next: Scope) {
    const stamp = epoch
    if (acting() || next === scope || !(await discard()) || stamp !== epoch) return
    if (next === 'project' && !page) return
    scope = next
    populate()
  }
  const emptyState = () => ({
    root: '',
    local: { entries: [] },
    project: { entries: [], reserved: [] },
    inherited: [],
  })
  function add(paths: string[]) {
    if (!paths.length) return
    if (
      paths.some(
        (p) => !(/^[A-Za-z]:[\\/]/.test(p) || /^\\\\[^?\\.]+\\[^\\]+/.test(p)) || /[\u0000\r\n]/.test(p),
      )
    ) {
      error = t('请使用文件夹的完整路径，每行一条。', 'Use one absolute folder path per line.')
      pasting = true
      redraw()
      focusPaths()
      return
    }
    const current = shownRows()
    const extra: Row[] = incoming(paths, scope === 'project' ? page : emptyState(), scope, current)
    if (extra.length) {
      edit = -1
      rows = current.concat(extra)
      removed = undefined
      if (scope === 'local' && !projectName.Text().trim()) projectName.SetText(leaf(rows[0].path))
      if (scope === 'project') begin(current.length)
    }
    const skipped = paths.length - extra.length
    if (skipped)
      warning = t('已跳过 ' + skipped + ' 个重复文件夹。', 'Skipped ' + skipped + ' duplicate folders.')
    redraw()
  }
  function promote(i: number) {
    if (i <= 0 || scope !== 'local' || acting()) return
    flush()
    const [primary] = rows.splice(i, 1)
    rows.unshift(primary)
    error = ''
    warning = ''
    move = false
    removed = undefined
    redraw()
  }
  async function pick(index = -1) {
    if (acting()) return
    const captured = epoch
    busy = 'pick'
    warning = ''
    error = ''
    redraw()
    try {
      if (index >= 0) {
        const selected = await Workspace.PickDirectoryAsync({
          title: t('更换源文件夹', 'Replace source folder'),
        })
        if (captured === epoch && selected)
          rows[index] = { ...rows[index], path: selected, status: '', active: true }
        return
      }
      let picked: string[] | undefined
      try {
        const res = await ctx.GetService('Process').RunAsync({
          program: 'pwsh.exe',
          args: [
            '-NoLogo',
            '-NoProfile',
            '-NonInteractive',
            '-STA',
            '-WindowStyle',
            'Hidden',
            '-Command',
            pickerScript(zh()),
          ],
          timeout: 300,
        })
        if (res.ok) {
          const selected = JSON.parse(res.stdout.trim())
          if (Array.isArray(selected) && selected.every((p) => typeof p === 'string')) picked = selected
        }
      } catch {
        /* If PowerShell 7 is absent, use the native single picker below. */
      }
      if (captured !== epoch) return
      if (picked === undefined) {
        const selected = await Workspace.PickDirectoryAsync({ title: t('添加源文件夹', 'Add source folder') })
        if (!selected || captured !== epoch) return
        picked = [selected]
        warning = t(
          '当前使用系统单选框。可继续添加，或点击「粘贴路径」一次添加多个目录。',
          'Single-folder picker in use. Add another or paste multiple paths.',
        )
      }
      add(picked)
    } catch (e) {
      if (captured === epoch) error = reason(e)
    } finally {
      if (captured === epoch) {
        busy = ''
        redraw()
      }
    }
  }
  function paste() {
    const paths = pathsEditor
      .Text()
      .split('\n')
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => (p.startsWith('"') && p.endsWith('"') ? p.slice(1, -1) : p))
    if (!paths.length) {
      error = t('请粘贴绝对路径，每行一条。', 'Paste one absolute path per line.')
      redraw()
      return
    }
    error = ''
    warning = ''
    pasting = false
    add(paths)
    if (!pasting) pathsEditor.SetText('')
  }
  function remove(i: number) {
    if (scope === 'local' && i === 0) return
    flush()
    removed = { index: i, row: rows[i] }
    rows.splice(i, 1)
    error = ''
    warning = ''
    redraw()
  }
  function undo() {
    if (!removed) return
    flush()
    rows.splice(removed.index, 0, removed.row)
    removed = undefined
    redraw()
  }

  function canMove(list: Row[]) {
    const s = Sessions.Routed()
    return (
      scope === 'local' &&
      !!s &&
      !s.busy &&
      !s.parentId &&
      boundSession === s.id &&
      list.length > 1 &&
      equal(s.directory, directory) &&
      !equal(directory, list[0].path) &&
      list.slice(1).some((r) => equal(r.path, directory))
    )
  }
  function issues(list: Row[]) {
    return errors(scope === 'project' ? page : emptyState(), scope, list)
  }
  async function save() {
    if (acting() || pasting) return
    const current = shownRows()
    const issue = issues(current).findIndex(Boolean)
    if (issue >= 0) {
      begin(issue)
      error = t('请检查别名和目录。', 'Check aliases and paths.')
      redraw()
      return
    }
    const stamp = epoch
    error = ''
    warning = ''
    busy = 'save'
    redraw()
    let committed = false
    try {
      if (scope === 'project') {
        if (!page || !dirty()) return
        if (
          !(await Dialog.ConfirmAsync({
            title: t('写入项目配置？', 'Update project configuration?'),
            body:
              t(
                '只更新下列文件中的 references。跨盘路径可能会随 Git 提交。',
                'Only references will change. Paths on other drives may be committed to Git.',
              ) +
              '\n' +
              page.project.file,
            confirmLabel: t('写入配置', 'Write configuration'),
            cancelLabel: t('取消', 'Cancel'),
          }))
        )
          return
        if (stamp !== epoch) return
        const reply = await call(
          'save',
          { scope, root: page.root, revision: page.project.revision, entries: current.map(rowData) },
          directory,
        )
        if (stamp !== epoch) return
        committed = true
        page = reply.state
        if (reply.warning) {
          scope = 'local'
          populate()
          warning = tr(reply.warning)
          return
        }
        Toast.Success(t('已更新项目共享引用', 'Shared references updated'))
        close()
        return
      }
      const name = projectName.Text().trim()
      if (!name || !current.length) return
      const primary = current[0].path
      const old = directory
      const changing = !!old && !equal(primary, old)
      const newLocation = changing || !page
      const state = newLocation ? await location(primary) : page!
      if (stamp !== epoch) return
      if (state.group && state.group.id !== selected?.id)
        throw Error(t('此主目录已经属于其他项目。', 'Another project already uses this primary folder.'))
      const sessionID = move ? boundSession : ''
      if (sessionID) {
        if (!canMove(current))
          throw Error(
            t(
              '当前会话状态已变化，请取消迁移或重新打开。',
              'Session changed. Uncheck the move option or reopen.',
            ),
          )
        if (
          !(await Dialog.ConfirmAsync({
            title: t('同时移动当前会话？', 'Move this session too?'),
            body:
              old +
              '\n→ ' +
              primary +
              '\n\n' +
              t(
                '关联的子会话和部分自动化也可能跟随。目标项目使用自己的权限。',
                'Linked child sessions and some automations may follow. Destination permissions apply.',
              ),
            confirmLabel: t('保存并移动', 'Save and move'),
            cancelLabel: t('取消', 'Cancel'),
          }))
        )
          return
        if (stamp !== epoch || !canMove(current)) return
      }
      const result = await call(
        'put',
        {
          id: selected?.id || '',
          revision: selected?.revision || '',
          name,
          folders: current.map(rowData),
        },
        primary,
      )
      committed = true
      useCatalog(result)
      const saved = result.group!
      const target = saved.folders[0].path
      if (changing) await location(old).catch(() => undefined)
      if (stamp !== epoch) return
      selected = saved
      directory = target
      draftKey = saved.id
      page = undefined
      populate()
      const latest = await location(target)
      if (stamp !== epoch) return
      page = latest
      if (latest.group?.revision !== saved.revision)
        throw Error(t('项目已在其他窗口更新。', 'Project changed in another window.'))
      populate()
      if (result.warning || latest.local.entries.some((r) => r.active === false)) {
        warning = tr(
          result.warning ||
            t(
              '部分引用未生效，请检查目录和别名。',
              'Some references are inactive. Check folders and aliases.',
            ),
        )
        return
      }
      if (sessionID) {
        if (Sessions.Routed()?.id !== sessionID)
          throw Error(t('活动会话已变化，未移动会话。', 'Active session changed. No session was moved.'))
        await call(
          'switchSession',
          { id: saved.id, revision: saved.revision, sessionID, from: old, to: target },
          old,
        )
      }
      if (stamp !== epoch) return
      Toast.Success(
        sessionID
          ? t('项目已保存，当前会话已移动', 'Project saved and session moved')
          : t('本地项目已保存', 'Local project saved'),
        name === leaf(target) ? name : name + '  ·  ' + leaf(target),
      )
      close()
    } catch (e) {
      if (stamp === epoch) {
        if (committed) warning = t('项目已保存。', 'Project saved. ') + reason(e)
        else error = reason(e)
      }
    } finally {
      if (stamp === epoch) {
        busy = ''
        redraw()
      }
    }
  }
  async function forget(group: Group, fromEditor = false) {
    if (
      acting() ||
      !(await Dialog.ConfirmAsync({
        title: removeTitle() + ' · ' + group.name,
        body: t(
          '只移除本地项目和它管理的引用。磁盘文件、原有会话和项目共享配置都会保留。',
          'Remove the local project and its managed references only. Files, sessions and shared configuration will stay.',
        ),
        confirmLabel: t('确认移除', 'Remove'),
        cancelLabel: t('取消', 'Cancel'),
        destructive: true,
      }))
    )
      return
    busy = 'forget'
    redraw()
    try {
      const result = await call('forget', { id: group.id, revision: group.revision })
      useCatalog(result)
      if (fromEditor) close()
      if (result.warning) Toast.Info(tr(result.warning))
      else Toast.Success(t('已移除本地项目', 'Local project removed'), group.name)
    } catch (e) {
      Toast.Error(reason(e))
      await reloadCatalog()
    } finally {
      busy = ''
      redraw()
    }
  }
  async function start(group: Group) {
    if (opening || !local()) return
    opening = true
    try {
      const state = await location(group.folders[0].path)
      if (!local()) return
      if (state.group?.revision !== group.revision) {
        await reloadCatalog()
        throw Error(t('列表已更新，请重新选择。', 'The list changed. Select the project again.'))
      }
      if (state.rootStatus) throw Error(tr(state.rootStatus))
      if (Dialog.IsOpen(libraryID)) Dialog.Close()
      Layout.OpenDraft({ directory: state.root, serverKey: 'local' })
    } catch (e) {
      Toast.Error(t('无法打开主目录', 'Cannot open primary folder'), reason(e))
    } finally {
      opening = false
    }
  }
  const newSession = () => t('新建会话', 'New session')
  function openLibrary() {
    if (!local()) return
    void reloadCatalog()
    Dialog.Open(libraryID)
  }
  function editProject(dir = '', g?: Group, suggestedName = '') {
    const fromList = Dialog.IsOpen(libraryID)
    if (fromList) {
      Dialog.Close()
      task.defer(() => open(dir, g, true, suggestedName))
    } else return open(dir, g, false, suggestedName)
  }
  async function more(g: Group, key: string) {
    const choice = await Menu.OpenAsync({
      anchorKey: key,
      label: g.name,
      side: 'bottom',
      align: 'end',
      minWidth: 192,
      items: [
        { id: 'start', title: newSession(), icon: 'plus' },
        { id: 'settings', title: settings(), icon: 'settings-gear' },
        { id: 'reveal', title: t('打开主文件夹', 'Show primary folder'), icon: 'folder' },
        { kind: 'separator' },
        { id: 'remove', title: removeTitle(), danger: true, icon: 'trash' },
      ],
    })
    if (!local()) return
    if (choice === 'start') return start(g)
    if (choice === 'settings') return editProject(g.folders[0].path, g)
    if (choice === 'reveal') return System.Reveal(g.folders[0].path)
    if (choice === 'remove') return forget(g)
  }
  const button = (text: string, fn: () => void, opts: UiButtonProps = {}) =>
    ui.button({
      text,
      size: 'small',
      variant: 'ghost',
      disabled: acting(),
      onPress: fn,
      ...opts,
    })
  const tool = (icon: string, label: string, fn: () => void, key?: string) =>
    ui.iconButton({
      key,
      icon,
      label,
      help: label,
      size: 'small',
      variant: 'ghost-muted',
      disabled: acting(),
      onPress: fn,
    })
  const small = (text: string, props: UiTextProps = {}) =>
    ui.text(text, { size: 12, color: 'text-weak', ...props })
  const primaryBadge = () =>
    ui.row(
      { h: 24, align: 'center', px: 9, radius: 8, border: 'border-base', borderWidth: 1, fill: 'surface-1' },
      [small(t('主要', 'Primary'), { weight: 'medium', color: 'text-base' })],
    )
  const homeAction = (label: string, action: () => void, key: string) =>
    button(problem ? t('重试', 'Retry') : label, problem ? reloadCatalog : action, {
      key,
      variant: 'neutral',
      disabled: acting() || (!ready && !problem),
    })

  const rowHeight = 32
  const homeRows = 5
  type FolderScroll = {
    revision: string
    first: number
    hover: boolean
    wheel: number
    drag?: { grab: number; top: number }
    target?: number
  }
  let folderScroll: FolderScroll | undefined
  function homeFolders(count: number, renderRow: (i: number) => UiNode, revision = '') {
    if (count <= homeRows) {
      folderScroll = undefined
      return ui.col(
        { w: 'full', gap: 0 },
        Array.from({ length: count }, (_, i) => renderRow(i)),
      )
    }
    if (folderScroll?.revision !== revision) folderScroll = { revision, first: 0, hover: false, wheel: 0 }
    const state = folderScroll
    const height = homeRows * rowHeight
    const thumb = Math.max(24, Math.round((height * homeRows) / count))
    const travel = height - thumb
    const last = count - homeRows
    const top = state.drag?.top ?? (state.first / last) * travel
    // scrollToIndex reveals the nearest edge. Request the last visible row
    // when moving down and the first when moving up.
    const scrollTo = (position: number) => {
      const first = Math.max(0, Math.min(last, Math.round(position)))
      if (first === state.first) return
      state.target = first < state.first ? first : first + homeRows - 1
      state.first = first
    }
    const drag: UiHandler = (e) => {
      const y = e.y ?? 0
      if (e.phase === 'down') {
        const inside = y >= top && y <= top + thumb
        state.drag = { grab: inside ? y - top : thumb / 2, top }
        state.wheel = 0
      }
      if (!state.drag) return
      const next = Math.max(0, Math.min(travel, y - state.drag.grab))
      if (!e.cancelled && next !== state.drag.top) {
        state.drag.top = next
        scrollTo((next / travel) * last)
      }
      if (e.phase === 'up' || e.cancelled) state.drag = undefined
      redraw()
    }
    // The list handles its own wheel input. Contract 1.22 also exposes wheel
    // deltas over the rail via canvas. Retain sub-row trackpad motion there.
    const rail = 'canvas' in ui && typeof ui.canvas === 'function' ? ui.canvas : ui.box
    const wheel: UiHandler = (e) => {
      if (!e.dy || state.drag) return
      state.wheel -= e.dy
      const rows = Math.round(state.wheel / rowHeight)
      if (!rows) return
      state.wheel -= rows * rowHeight
      scrollTo(state.first + rows)
      redraw()
    }
    return ui.row({ w: 'full', h: height, gap: 0 }, [
      ui.virtualList({
        key: 'ocf-home-scroll-' + revision,
        w: 'full',
        h: height,
        estimatedRowHeight: rowHeight,
        version: zh() ? 'zh' : 'en',
        count,
        renderRow,
        scrollToIndex: state.target,
        onScroll: (e) => {
          const first = Math.max(0, Math.min(last, (e.y ?? 0) / rowHeight))
          if (state.first === first && state.target === undefined) return
          state.first = first
          state.target = undefined
          redraw()
        },
      }),
      // The hit area is wider than the visible rail.
      rail(
        {
          key: 'ocf-home-track',
          pin: { top: 0, right: 0 },
          w: 16,
          h: height,
          onScroll: wheel,
        },
        [
          ui.box(
            {
              key: 'ocf-home-rail',
              w: 16,
              h: height,
              onDrag: drag,
              onHover: (e) => {
                state.hover = !!e.entered
                if (!state.hover) state.wheel = 0
                redraw()
              },
            },
            [
              ui.box({ pin: { right: 4, top: 0 }, w: 6, h: height, radius: 3, fill: 'surface-2' }),
              ui.box({
                key: 'ocf-home-thumb',
                pin: { right: 4, top },
                w: 6,
                h: thumb,
                radius: 3,
                fill: state.hover || state.drag ? 'icon-weak' : 'icon-weaker',
              }),
            ],
          ),
        ],
      ),
    ])
  }

  // Home owns its selection independently of any session or draft. A matching
  // primary wins. After a swap the old primary still identifies its group.
  function homeSelection(dir: string) {
    const primary = groupFor(dir)
    const related = primary ? [] : items.filter((g) => g.folders.slice(1).some((r) => equal(r.path, dir)))
    const group = primary ?? (related.length === 1 ? related[0] : undefined)
    const folders = group ? group.folders.map((r) => r.path) : [dir]
    const projects = !group && Server.Resource('/api/project', generation, false, { server: 'local' }).json
    const native = Array.isArray(projects)
      ? projects.find((p) => typeof p?.canonical === 'string' && equal(p.canonical, dir))
      : undefined
    const key = 'ocf-home-manage'
    async function manage() {
      if (group) return editProject(group.folders[0].path, group)
      // Only ask when a shared reference cannot identify one project.
      if (related.length > 1) {
        const choice = await Menu.OpenAsync({
          anchorKey: key,
          label: t('选择要管理的项目', 'Choose a project to manage'),
          side: 'bottom',
          align: 'end',
          minWidth: 192,
          items: [
            ...related.map((g) => ({ id: g.id, title: g.name, detail: leaf(g.folders[0].path) })),
            { kind: 'separator' },
            { id: 'new', title: t('以此目录新建', 'Use as primary') },
          ],
        })
        if (!local()) return
        const target = related.find((g) => g.id === choice)
        if (target) return editProject(target.folders[0].path, target)
        if (choice !== 'new') return
      }
      return editProject(dir, undefined, native?.name?.trim() || leaf(dir))
    }
    const names = folders.map(leaf)
    const seen = new Set<string>()
    const duplicates = new Set<string>()
    for (const name of names) {
      const normalized = name.toLowerCase()
      if (seen.has(normalized)) duplicates.add(normalized)
      seen.add(normalized)
    }
    const renderRow = (i: number) => {
      const path = folders[i]
      const duplicate = duplicates.has(names[i].toLowerCase())
      return ui.row(
        {
          key: 'ocf-home-folder-' + i,
          w: 'full',
          h: rowHeight,
          gap: 8,
          pl: 8,
          pr: folders.length > homeRows ? 20 : 8,
          align: 'center',
          help: path,
        },
        [
          ui.icon('folder', { size: 16, color: 'icon-base' }),
          ui.text(duplicate ? short(path, 58) : names[i], {
            size: 13,
            weight: 'medium',
            color: 'text-strong',
            shrink: true,
            truncate: true,
            help: path,
          }),
          i === 0 && (related.length > 1 ? ui.badge({ text: t('引用', 'Reference') }) : primaryBadge()),
        ],
      )
    }
    return ui.col({ key: 'ocf-home-current', w: 'full', gap: 6 }, [
      ui.row({ w: 'full', align: 'center', gap: 8 }, [
        ui.text(t('源文件夹（' + folders.length + '）', 'Source folders (' + folders.length + ')'), {
          size: 14,
          weight: 'semibold',
          color: 'text-strong',
        }),
        ui.spacer({ grow: 1 }),
        homeAction(t('管理', 'Manage'), manage, key),
      ]),
      !!problem && small(problem, { wrap: true, maxLines: 2, color: 'status-danger-strong' }),
      homeFolders(folders.length, renderRow, group?.revision),
    ])
  }
  function projectList(place: 'home' | 'side' | 'library', dir: string) {
    const sidebar = place === 'side'
    const hide = collapsed && sidebar
    const empty = place !== 'home' && !hide && ready && !problem && !items.length
    const create = () => editProject()
    const key = 'ocf-new-' + place
    return ui.col({ key: 'ocf-list-' + place, w: 'full', gap: 4 }, [
      ui.row({ w: 'full', align: 'center', gap: 2 }, [
        sidebar
          ? button(
              heading(),
              () => {
                collapsed = !collapsed
                redraw()
              },
              { variant: 'ghost-muted', icon: hide ? 'chevron-right' : 'chevron-down' },
            )
          : ui.text(heading(), { size: 14, weight: 'semibold', color: 'text-strong' }),
        ui.spacer({ grow: 1 }),
        place !== 'home' &&
          !empty &&
          tool('refresh', t('刷新本地项目', 'Refresh local projects'), reloadCatalog),
        place === 'home'
          ? homeAction(newTitle(), create, key)
          : !empty && tool('plus', newTitle(), create, key),
      ]),
      !hide && !!problem && small(problem, { wrap: true, maxLines: 2, color: 'status-danger-strong' }),
      empty && button(newTitle(), create, { key, icon: 'plus', variant: 'neutral' }),
      !hide &&
        items.length > 0 &&
        ui.col(
          { w: 'full', gap: 2, maxH: sidebar ? 178 : place === 'home' ? 188 : 360, scrollY: true },
          items.map((g) => {
            const primary = g.folders[0].path
            const key = 'ocf-more-' + place + '-' + g.id
            const active = dir && equal(dir, primary)
            return ui.row(
              {
                key: 'ocf-' + place + '-' + g.id,
                w: 'full',
                h: 32,
                px: 4,
                gap: 4,
                align: 'center',
                fill: active ? 'surface-selected' : undefined,
                hover: 'surface-hover',
                radius: 7,
              },
              [
                ui.row(
                  {
                    role: 'button',
                    label: g.name,
                    help: primary,
                    focusable: true,
                    cursor: 'pointer',
                    grow: 1,
                    minW: 0,
                    h: 30,
                    pl: 4,
                    align: 'center',
                    gap: 8,
                    onPress: () => start(g),
                  },
                  [
                    ui.icon('folder', { size: 15, color: 'icon-base' }),
                    ui.text(g.name, {
                      size: 13,
                      weight: active ? 'semibold' : 'regular',
                      shrink: true,
                      truncate: true,
                      color: 'text-strong',
                    }),
                    !sidebar && small(leaf(primary), { shrink: true, truncate: true }),
                  ],
                ),
                tool(
                  'outline-dots',
                  zh() ? g.name + ' 的更多操作' : 'More actions for ' + g.name,
                  () => more(g, key),
                  key,
                ),
              ],
            )
          }),
        ),
    ])
  }
  function rowView(row: Row, i: number, problem: string) {
    const main = scope === 'local' && i === 0
    const expanded = i === edit
    const issue =
      problem ||
      row.status ||
      (row.active === false ? t('引用未生效，请检查别名。', 'Inactive reference. Check the alias.') : '')
    const toggle = () => begin(expanded ? -1 : i)
    return ui.col(
      {
        key: 'ocf-ref-' + i,
        w: 'full',
        gap: 8,
        px: 10,
        py: 7,
        fill: expanded ? 'surface-1' : undefined,
        radius: 6,
        hoverGroup: true,
      },
      [
        ui.row({ w: 'full', align: 'center', gap: 8 }, [
          ui.row(
            {
              grow: 1,
              minW: 0,
              align: 'center',
              gap: 8,
              help: row.path,
              role: 'button',
              label: leaf(row.path),
              cursor: 'pointer',
              onPress: toggle,
              disabled: acting(),
              focusable: true,
              h: 28,
            },
            [
              ui.icon('folder', { size: 16, color: 'icon-base' }),
              ui.text(leaf(row.path), {
                size: 14,
                shrink: true,
                truncate: true,
                color: 'text-strong',
                weight: main ? 'semibold' : 'regular',
              }),
              row.hidden && !main && ui.badge({ text: t('隐藏', 'Hidden') }),
              !main && row.name !== leaf(row.path) && small('@' + row.name, { maxW: 125, truncate: true }),
            ],
          ),
          main && primaryBadge(),
          !main &&
            scope === 'local' &&
            ui.row({ revealOnHover: !expanded }, [
              button(t('设为主要', 'Set as primary'), () => promote(i), {
                help: t('用这个文件夹启动新会话', 'Start new sessions here'),
              }),
            ]),
          tool('arrow-up-right', t('在文件管理器中显示', 'Show in Explorer'), () => System.Reveal(row.path)),
          !main && tool('close', t('移除引用', 'Remove reference'), () => remove(i)),
        ]),
        expanded &&
          ui.col({ w: 'full', gap: 8, px: 4, pb: 5 }, [
            small(short(row.path, 78), { help: row.path, truncate: true, dir: 'ltr' }),
            ui.row({ w: 'full', gap: 10 }, [
              ui.col({ w: '32%', gap: 4 }, [
                small(t('别名', 'Alias')),
                ui.field({
                  key: 'alias',
                  editor: alias,
                  label: t('别名', 'Alias'),
                  w: 'full',
                  placeholder: t('例如 web', 'e.g. web'),
                  invalid: !!problem,
                  disabled: acting(),
                }),
              ]),
              ui.col({ grow: 1, minW: 0, gap: 4 }, [
                small(t('用途说明', 'Description')),
                ui.field({
                  key: 'description',
                  editor: description,
                  label: t('用途说明', 'Description'),
                  w: 'full',
                  placeholder: t('可选，告诉 AI 何时查看此目录', 'Optional guidance for the agent'),
                  disabled: acting(),
                }),
              ]),
            ]),
            ui.row({ w: 'full', align: 'center', justify: 'between' }, [
              main
                ? small(
                    t(
                      '切换主要目录后会沿用此别名。',
                      'This alias is used when another folder becomes primary.',
                    ),
                    { shrink: true, wrap: true },
                  )
                : ui.checkbox({
                    text: t('在 @ 列表中显示', 'Show in @ mentions'),
                    checked: !row.hidden,
                    disabled: acting(),
                    onChange: () => {
                      rows[i] = { ...rows[i], hidden: !rows[i].hidden }
                      redraw()
                    },
                  }),
              button(t('更换文件夹', 'Replace folder'), () => pick(i), { variant: 'neutral' }),
            ]),
          ]),
        !!issue && small(tr(issue), { color: 'status-danger-strong', wrap: true }),
      ],
    )
  }
  function render() {
    const current = shownRows(),
      problems = issues(current),
      shared = scope === 'project'
    const blocked = shared && (!page || !!page.project.error)
    const canAdd = !blocked && !acting() && !pasting
    const failure = error || (shared ? page?.project.error : '') || ''
    const others = page?.inherited || []
    const swap = !shared && !!directory && !!current.length && !equal(directory, current[0].path)
    const saveEnabled =
      canAdd && (shared ? dirty() : !!current.length && !!projectName.Text().trim() && (!selected || dirty()))
    const label = shared
      ? t('项目共享引用', 'Shared references')
      : selected
        ? t('编辑项目', 'Edit project')
        : directory
          ? settings()
          : newTitle()
    const importable = page?.project.entries.filter((r) => !current.some((x) => equal(x.path, r.path))) || []
    return ui.col({ w: 'full', h: 'full', pad: 18, gap: 12 }, [
      ui.row({ w: 'full', align: 'center', justify: 'between' }, [
        ui.text(label, { size: 17, weight: 'semibold', color: 'text-strong' }),
        tool('close', t('关闭', 'Close'), async () => {
          if (await discard()) close()
        }),
      ]),
      shared
        ? small(short(directory, 76), { help: directory, truncate: true })
        : ui.field({
            key: 'project_name',
            label: t('项目名称', 'Project name'),
            editor: projectName,
            icon: 'folder',
            w: 'full',
            size: 'large',
            placeholder: t('项目名称', 'Project name'),
            disabled: acting(),
          }),
      ui.row({ w: 'full', align: 'center', gap: 5 }, [
        ui.text(
          (shared ? t('共享文件夹', 'Shared folders') : t('源文件夹', 'Source folders')) +
            '  ' +
            current.length,
          { size: 13, weight: 'semibold', color: 'text-strong' },
        ),
        ui.spacer({ grow: 1 }),
        !!directory &&
          tool('refresh', t('刷新', 'Refresh'), async () => {
            if (!(await discard())) return
            const g = selected,
              d = directory
            const back = returnToList,
              suggestedName = nativeName
            close(false)
            task.defer(() => open(d, g, back, suggestedName))
          }),
        button(
          t('粘贴路径', 'Paste paths'),
          () => {
            flush()
            pasting = true
            warning = ''
            error = ''
            redraw()
            focusPaths()
          },
          { disabled: !canAdd },
        ),
        button(t('添加文件夹', 'Add folders'), () => pick(), {
          icon: 'plus',
          variant: 'neutral',
          disabled: !canAdd,
          loading: busy === 'pick',
        }),
      ]),
      !!failure && small(tr(failure), { color: 'status-danger-strong', wrap: true, maxLines: 3 }),
      !!warning && small(warning, { color: 'status-warning', wrap: true, maxLines: 3 }),
      !!removed &&
        ui.row(
          { w: 'full', align: 'center', justify: 'between', px: 8, py: 3, radius: 6, fill: 'surface-1' },
          [
            small(t('已从列表移除 ', 'Removed from list · ') + leaf(removed.row.path), {
              shrink: true,
              truncate: true,
            }),
            button(t('撤销', 'Undo'), undo),
          ],
        ),
      ui.col(
        {
          key: 'items-' + scope,
          w: 'full',
          grow: 1,
          minH: 0,
          shrink: true,
          scrollY: true,
          border: 'border-weak',
          borderWidth: 1,
          radius: 9,
          pad: 5,
        },
        [
          busy === 'load' && small(t('正在读取项目…', 'Reading project…')),
          pasting &&
            ui.col({ gap: 8, w: 'full', fill: 'surface-1', pad: 12, radius: 8 }, [
              small(
                t(
                  '请输入完整路径，每行一条。支持从资源管理器复制的带引号路径。',
                  'Paste one absolute path per line. Quoted paths from Explorer are supported.',
                ),
                { wrap: true },
              ),
              ui.field({
                editor: pathsEditor,
                key: 'paths',
                label: t('文件夹路径', 'Folder paths'),
                w: 'full',
                h: 94,
                multiline: true,
                placeholder: 'D:\\projects\\frontend',
              }),
              ui.row({ gap: 6, w: 'full', justify: 'end' }, [
                button(t('返回', 'Back'), () => {
                  pasting = false
                  error = ''
                  pathsEditor.SetText('')
                  redraw()
                }),
                button(t('加入列表', 'Add to list'), paste, { variant: 'neutral' }),
              ]),
            ]),
          !current.length &&
            !pasting &&
            !busy &&
            ui.col({ w: 'full', align: 'center', gap: 12, py: 54 }, [
              ui.icon('folder-add-left', { size: 28, color: 'icon-base' }),
              ui.text(t('添加文件夹开始使用', 'Add folders to get started'), { size: 14, weight: 'medium' }),
              small(
                shared
                  ? t('共享引用会写入项目配置。', 'Shared references are written to project configuration.')
                  : t(
                      '第一个文件夹默认为主要，可随时切换。',
                      'The first folder starts as primary. You can switch it later.',
                    ),
              ),
            ]),
          ...current.map((r, i) =>
            ui.col({ w: 'full' }, [
              i > 0 && ui.divider({ color: 'border-weak' }),
              rowView(r, i, problems[i]),
            ]),
          ),
        ],
      ),
      shared
        ? small(t('保存前将确认写入的配置文件。', 'You will confirm the configuration file before saving.'), {
            wrap: true,
          })
        : swap
          ? ui.col({ w: 'full', gap: 6 }, [
              small(t('新会话将从此目录开始 · ', 'New sessions will start in ') + leaf(current[0].path), {
                color: 'text-strong',
                help: current[0].path,
                truncate: true,
              }),
              canMove(current) &&
                ui.checkbox({
                  text: t('同时将当前会话移到新主目录', 'Also move this session to the new primary folder'),
                  checked: move,
                  disabled: acting(),
                  onChange: () => {
                    move = !move
                    redraw()
                  },
                }),
            ])
          : small(
              t(
                '仅保存在本机。点击文件夹名称可编辑别名和用途。',
                'Saved locally. Click a folder name to edit its alias and description.',
              ),
            ),
      !shared &&
        showMore &&
        !!page &&
        ui.col({ w: 'full', gap: 5 }, [
          ui.row({ align: 'center', gap: 6 }, [
            button(t('项目共享', 'Shared references'), () => switchTo('project'), { variant: 'neutral' }),
            !!importable.length &&
              button(t('导入共享目录', 'Import shared folders'), () => {
                flush()
                rows = rows.concat(importable.map(rowData))
                showMore = false
                redraw()
              }),
            !!others.length &&
              small(t('其他只读引用 · ', 'Other read-only references · ') + others.length, {
                help: others.map((x) => '@' + x.name + '   ' + x.path).join('\n'),
              }),
          ]),
        ]),
      ui.divider(),
      ui.row({ w: 'full', align: 'center', gap: 5 }, [
        !shared && !!selected && button(removeTitle(), () => forget(selected!, true), { variant: 'danger' }),
        !!page &&
          button(
            shared ? t('返回项目', 'Back to project') : t('高级设置', 'Advanced'),
            () => {
              if (shared) return switchTo('local')
              showMore = !showMore
              redraw()
            },
            { variant: 'ghost-muted' },
          ),
        ui.spacer({ grow: 1 }),
        button(
          t('取消', 'Cancel'),
          async () => {
            if (await discard()) close()
          },
          { size: 'normal' },
        ),
        button(t('保存', 'Save'), save, {
          variant: 'contrast',
          size: 'normal',
          loading: busy === 'save',
          disabled: !saveEnabled,
        }),
      ]),
    ])
  }
  ctx.AddDialog({
    id: dialogID,
    title: settings(),
    size: 'large',
    onDismiss: dismiss,
    render: (view) =>
      view.Memo(
        'folders-page',
        [
          changed.Version(),
          pathsEditor.Version(),
          alias.Version(),
          description.Version(),
          projectName.Version(),
          Sessions.Routed()?.busy,
        ].join('-'),
        render,
      ),
  })
  ctx.AddDialog({
    id: libraryID,
    title: heading(),
    size: 'tall',
    render: () =>
      ui.col({ w: 'full', gap: 12, pad: 16 }, [
        projectList('library', current()),
        button(t('关闭', 'Close'), () => Dialog.Close()),
      ]),
  })
  ctx.AddCommand({
    id: 'manage',
    title: settings(),
    group: t('项目', 'Projects'),
    section: 'session',
    keywords: 'folders references 本地项目 源文件夹 目录',
    slash: { name: 'folders' },
    description: t('管理主文件夹和引用', 'Manage the primary folder and references'),
    enabled: local,
    run: () => (current() ? open(current(), groupFor(current())) : openLibrary()),
  })
  ctx.AddSlot({
    id: 'side-projects',
    at: 'sidebar.section',
    render: (_view, props) => (local() ? projectList('side', props.directory || '') : null),
  })
  ctx.AddSlot({
    id: 'home-projects',
    at: 'home.main',
    render: (_view, props) =>
      local() ? (props.directory ? homeSelection(props.directory) : projectList('home', '')) : null,
  })
  ctx.AddSlot({
    id: 'draft-projects',
    at: 'new-session.composer.after',
    render: (_view, props) => {
      if (!local()) return null
      const dir = props.directory || current()
      const g = dir && groupFor(dir)
      return ui.row({ w: 'full', align: 'center', gap: 6 }, [
        button(heading(), openLibrary, { icon: 'folder', variant: 'ghost-muted' }),
        !!dir &&
          button(
            g ? g.name + '  ·  ' + settings() : t('管理当前文件夹', 'Manage current folder'),
            () => open(dir, g || undefined),
            { variant: 'ghost-muted' },
          ),
      ])
    },
  })
  ctx.AddSlot({
    id: 'location',
    at: 'session.location.menu',
    render: (_view, props) =>
      local() && props.directory
        ? button(settings(), () => open(props.directory!, groupFor(props.directory!)), { icon: 'folder' })
        : null,
  })
  Server.Connected.Connect((connected) => {
    if (connected) void reloadCatalog()
  })
  Servers.Changed.Connect(() => {
    if (!ready && local()) void reloadCatalog()
  })
  task.defer(() => reloadCatalog())
})
