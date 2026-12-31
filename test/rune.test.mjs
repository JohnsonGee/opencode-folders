// Offline interaction tests. Load the distributable entry exactly as the Rune
// window host does. The harness cannot execute a real process or HTTP request.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { ID } from '../src/contract.mjs'

const builds = {
  1.21: { folder: 'dist-rune26', permission: 'server-write' },
  1.22: { folder: 'dist-rune', permission: 'server-rpc' },
}
const asset = (contract, name) =>
  readFileSync(new URL('../' + builds[contract].folder + '/' + ID + '/' + name, import.meta.url), 'utf8')
const root = 'C:\\Projects\\主项目'
const frontend = 'C:\\Projects\\frontend'
const docs = 'D:\\产品 文档'
const row = (name, path, description = '') => ({ name, path, description, hidden: false })
const active = (item) => ({ ...item, status: '', active: true })
function signal() {
  const listeners = new Set()
  let revision = 0
  return {
    Connect(fn) {
      listeners.add(fn)
      return { Disconnect: () => listeners.delete(fn) }
    },
    Fire(...args) {
      revision++
      for (const fn of listeners) fn(...args)
    },
    Version: () => revision,
  }
}
function editor(value = '') {
  const Changed = signal()
  return {
    Changed,
    Text: () => value,
    SetText(next) {
      if (value === next) return
      value = next
      Changed.Fire(next)
    },
    Version: Changed.Version,
    Focus() {},
    SelectAll() {},
    Submitted: signal(),
  }
}

// Record only the public UI control surface. Layout is exercised separately in Desktop.
const ui = {}
for (const kind of [
  'col',
  'row',
  'box',
  'frame',
  'text',
  'divider',
  'spacer',
  'icon',
  'field',
  'button',
  'iconButton',
  'checkbox',
  'switch',
  'badge',
  'loader',
  'dialogHeader',
  'tooltip',
  'segmented',
  'pill',
  'listbox',
  'virtualList',
  'option',
]) {
  ui[kind] = (...args) => {
    const literal = ['text', 'icon'].includes(kind) ? args.shift() : undefined
    const children = Array.isArray(args.at(-1)) ? args.pop() : []
    const props = Object.assign({}, ...args)
    if (kind === 'field') assert.equal(typeof props.editor?.Text, 'function')
    if (kind === 'iconButton') assert.ok(props.label, 'icon buttons must have an accessible name')
    return { kind, literal, props, children }
  }
}
function flatten(node) {
  return node ? [node, ...node.children.flatMap(flatten)] : []
}
function createView() {
  const memo = new Map()
  return {
    dark: false,
    reducedMotion: true,
    Handler: (fn) => fn,
    Memo(key, version, build) {
      const last = memo.get(key)
      if (last && last.version === version) return last.value
      const value = build()
      memo.set(key, { version, value })
      return value
    },
  }
}

const other = 'E:\\tools'
const source = row('api', root)
const web = row('web', frontend, 'Client pages')
const manual = row('docs', docs)
const sample = () => ({ id: 'store', revision: 'r1', name: 'Store', folders: [source, web, manual] })
const second = () => ({ id: 'tools', revision: 's1', name: 'Tools', folders: [row('tools', other)] })
const endpoint = {
  side: 'sidebar.section',
  home: 'home.main',
  draft: 'new-session.composer.after',
  menu: 'session.location.menu',
}

// Keep catalog, directory snapshots and shared settings separate. Each response
// crosses a clone boundary just like a real RPC, so UI edits cannot mutate remote data.
async function fixture({
  contract = '1.22',
  locale = 'zh-CN',
  projects = [sample()],
  directory = root,
  server = 'local',
  draft = false,
} = {}) {
  const view = createView()
  const calls = [],
    messages = [],
    processes = [],
    confirmations = [],
    picks = [],
    reveals = [],
    opened = [],
    menus = []
  const slots = new Map(),
    dialogs = new Map(),
    locations = new Map()
  const env = {
    server,
    directory,
    locale,
    projects,
    draft,
    sessionId: 'main',
    busy: false,
    parentId: null,
    paths: [frontend, docs],
    single: other,
    confirm: true,
    choice: null,
  }
  let modal,
    command,
    revision = 1
  function location(path) {
    if (!locations.has(path))
      locations.set(path, {
        root: path,
        rootStatus: '',
        project: {
          revision: 'shared-' + path,
          file: path + '\\opencode.jsonc',
          entries: [],
          error: '',
          reserved: [],
        },
        inherited: [],
      })
    return locations.get(path)
  }
  function snapshot(path) {
    const group = env.projects.find((g) => g.folders[0].path === path) ?? null
    const data = structuredClone(location(path))
    data.group = group
    data.local = {
      entries: (group?.folders.slice(1) ?? []).map((r) => ({ ...active(r), ...env.status?.[r.path] })),
    }
    return data
  }
  function respond(method, input, opts) {
    switch (method) {
      case 'catalog':
        return { projects: env.projects }
      case 'list':
        return { state: snapshot(opts.directory) }
      case 'put': {
        const group = {
          id: input.id || 'new-project',
          name: input.name,
          revision: 'r' + ++revision,
          folders: input.folders,
        }
        env.projects = env.projects.filter((g) => g.id !== group.id).concat(group)
        return { group, projects: env.projects, warning: env.warning ?? '' }
      }
      case 'forget':
        env.projects = env.projects.filter((g) => g.id !== input.id)
        return { projects: env.projects }
      case 'save': {
        const project = location(opts.directory).project
        project.entries = input.entries.map(active)
        project.revision += '-updated'
        return { state: snapshot(opts.directory) }
      }
      case 'switchSession':
        env.directory = input.to
        return { moved: true, directory: input.to }
      default:
        throw Error('Unsupported method ' + method)
    }
  }
  const Dialog = {
    Open(id, data) {
      assert.ok(dialogs.has(id))
      modal = { id, data }
    },
    Close() {
      modal = undefined
    },
    IsOpen: (id) => modal?.id === id,
    async ConfirmAsync(opts) {
      confirmations.push(structuredClone(opts))
      return env.confirm
    },
  }
  const Server = {
    IsLocal: () => env.server === 'local' || env.server === 'http://127.0.0.1:8001',
    Resource(path, _version, _items, opts) {
      assert.equal(path, '/api/project')
      assert.equal(opts.server, 'local')
      return { json: env.nativeProjects ?? [] }
    },
    Connected: signal(),
    async RpcAsync(id, method, input, options) {
      const call = structuredClone({ id, method, input, options })
      calls.push(call)
      const override = await env.override?.(call)
      if (override?.status) return override
      const output = override ?? { ok: true, ...respond(method, call.input, call.options) }
      return { ok: true, status: 200, json: { output: structuredClone(output) } }
    },
  }
  const services = {
    Server,
    Dialog,
    I18n: { Locale: () => ({ id: env.locale, tag: env.locale }), Changed: signal() },
    Servers: { Current: () => env.server, Changed: signal() },
    Sessions: {
      Routed: () =>
        env.directory && !env.draft
          ? {
              id: env.sessionId,
              directory: env.directory,
              serverId: env.server,
              busy: env.busy,
              parentId: env.parentId,
            }
          : null,
    },
    Composer: { Active: () => !!env.directory, Directory: () => env.directory },
    Layout: {
      OpenDraft(opts) {
        opened.push(structuredClone(opts))
      },
    },
    Menu: {
      async OpenAsync(opts) {
        menus.push(structuredClone(opts))
        return env.choice
      },
    },
    Workspace: {
      async PickDirectoryAsync(opts) {
        picks.push(opts)
        return env.single
      },
    },
    System: {
      Reveal(path) {
        reveals.push(path)
      },
    },
    Process: {
      async RunAsync(opts) {
        processes.push(structuredClone(opts))
        if (env.processError) return { ok: false, code: 1, stdout: '', stderr: 'pwsh unavailable' }
        return { ok: true, code: 0, stdout: JSON.stringify(env.paths), stderr: '' }
      },
    },
    Toast: {
      Info: (...args) => messages.push(['info', ...args]),
      Success: (...args) => messages.push(['success', ...args]),
      Error: (...args) => messages.push(['error', ...args]),
    },
  }
  const ctx = {
    id: ID,
    half: 'window',
    contract,
    options: {},
    services,
    CreateEditor: editor,
    CreateSignal: signal,
    GetService(name) {
      assert.ok(Object.hasOwn(services, name), 'Unknown service ' + name)
      return services[name]
    },
    AddDialog(item) {
      assert(!dialogs.has(item.id))
      dialogs.set(item.id, item)
    },
    AddSlot(item) {
      assert(!slots.has(item.at))
      slots.set(item.at, item)
    },
    AddCommand(item) {
      command = item
    },
  }
  // Collapse frame delays while retaining async ordering. Host tasks never touch
  // user files or start an executable, even in the multi-select tests.
  const pending = []
  function schedule(fn, ...args) {
    pending.push(Promise.resolve().then(() => fn(...args)))
    return { cancel() {} }
  }
  const task = {
    spawn: schedule,
    defer: schedule,
    delay: (_seconds, fn, ...args) => schedule(fn, ...args),
    wait: async (n) => n,
  }
  const module = { exports: {} }
  const require = (name) => {
    if (name === '@opencode/plugin') return { contract, defineWindow: (setup) => setup }
    if (name === '@opencode/ui') return ui
    throw Error('Unexpected runtime dependency ' + name)
  }
  runInNewContext(
    asset(contract, 'gui/init.js'),
    { module, exports: module.exports, require, task },
    { timeout: 2000, filename: 'gui/init.js' },
  )
  async function invoke(fn, ...args) {
    await fn(...args)
    await new Promise((resolve) => setImmediate(resolve))
    while (pending.length) await Promise.all(pending.splice(0))
  }
  await invoke(module.exports, ctx)
  function nodes(place = 'modal', path = env.directory) {
    if (place === 'modal') {
      assert.ok(modal, 'No dialog open. Notifications: ' + JSON.stringify(messages))
      return flatten(dialogs.get(modal.id).render(view, { data: modal.data }))
    }
    if (typeof place === 'number') {
      const item = nodes().find((n) => n.props.key === 'ocf-ref-' + place)
      assert.ok(item, 'No folder row ' + place)
      return flatten(item)
    }
    const slot = slots.get(endpoint[place])
    assert.ok(slot, 'Missing slot ' + place)
    return flatten(slot.render(view, { directory: path, shown: true, server: env.server }))
  }
  const labels = (place) =>
    nodes(place)
      .flatMap((n) => [n.literal, n.props.text, n.props.label, n.props.title])
      .filter(Boolean)
      .join(' ')
  function find(label, place) {
    const match = nodes(place).find(
      (n) => (n.props.onPress || n.props.onChange) && [n.props.text, n.props.label].includes(label),
    )
    assert.ok(match, 'Missing ' + label + ' in ' + labels(place))
    return match.props
  }
  async function press(label, place) {
    const p = find(label, place)
    assert.ok(!p.disabled && !p.loading, 'Disabled ' + label)
    await invoke(p.onPress ?? p.onChange, { checked: !p.checked })
  }
  function field(key) {
    const entry = nodes().find((n) => n.kind === 'field' && n.props.key === key)
    assert.ok(entry, 'Missing editor ' + key + ' in ' + labels())
    return entry.props.editor
  }
  const dismiss = () => {
    const spec = dialogs.get(modal.id)
    modal = undefined
    spec.onDismiss?.()
  }
  return {
    env,
    calls,
    location,
    opened,
    command,
    menus,
    services,
    messages,
    processes,
    confirmations,
    picks,
    reveals,
    invoke,
    nodes,
    find,
    press,
    field,
    labels,
    dismiss,
    open: () => invoke(command.run),
    modal: () => modal?.id,
    writes: () => calls.filter((c) => !['list', 'catalog'].includes(c.method)),
  }
}

for (const contract of ['1.21', '1.22']) {
  test('Rune ' + contract + ' 清单保留插件 ID，按宿主版本声明接口和权限', () => {
    const pkg = JSON.parse(asset(contract, 'package.json'))
    const manifest = asset(contract, 'gui/plugin.toml')
    assert.equal(pkg.name, ID)
    assert.equal(pkg.exports['./gui-experimental'], './gui/plugin.toml')
    assert.ok(manifest.includes('contract = "' + contract + '"'))
    assert.ok(manifest.includes('id = "' + ID + '"'))
    assert.ok(manifest.includes('entry = "init.js"'))
    const capabilities = JSON.parse(manifest.match(/^capabilities\s*=\s*(\[.*\])/m)[1])
    assert.deepEqual(capabilities.sort(), ['process', builds[contract].permission].sort())
  })
  test('Rune ' + contract + ' 本地项目侧栏、主页、新草稿、会话菜单及 /folders 使用同一目录', async () => {
    const h = await fixture({ contract })
    assert.equal(h.command.slash.name, 'folders')
    assert.equal(h.command.enabled(), true)
    assert.deepEqual(
      h.calls.map((c) => c.method),
      ['catalog'],
    )
    assert.match(h.labels('side'), /本地项目.*Store/)
    selectedHome(h, root, ['主项目', 'frontend', '产品 文档'])
    await h.press('本地项目', 'side')
    assert.doesNotMatch(h.labels('side'), /Store/)
    selectedHome(h, root, ['主项目', 'frontend', '产品 文档'])
    await h.press('本地项目', 'side')
    await h.press('Store', 'side')
    assert.deepEqual(h.opened, [{ directory: root, serverKey: 'local' }])
    await h.press('本地项目设置', 'menu')
    assert.equal(h.field('project_name').Text(), 'Store')
    assert.equal(h.find('保存').disabled, true)
    await h.press('取消')
    await h.open()
    assert.equal(h.modal(), 'manager')
    assert.equal(h.calls.at(-1).options.directory, root)
    assert.ok(h.calls.every((c) => c.id === ID && c.options.server === 'local'))
    await h.press('取消')
    h.env.draft = true
    await h.press('本地项目', 'draft')
    assert.equal(h.modal(), 'projects')
    await h.press('Store')
    assert.equal(h.modal(), undefined)
    assert.equal(h.opened.length, 2)
    assert.equal(h.writes().length, 0)
  })
}

// Home's slot owns its native project selection independently of the routed session.
// In this state, even a clickable row without a visible button violates the contract.
function selectedHome(h, dir, names, primary = true) {
  const nodes = h.nodes('home', dir)
  const zh = h.env.locale.startsWith('zh')
  const interactive = nodes.filter(
    ({ kind, props }) =>
      ['button', 'iconButton', 'field', 'checkbox', 'switch', 'option'].includes(kind) ||
      props.role === 'button' ||
      props.focusable ||
      props.cursor === 'pointer' ||
      Object.keys(props).some((key) => /^on[A-Z]/.test(key) && typeof props[key] === 'function'),
  )
  assert.equal(interactive.length, 1, 'Only Manage can be interactive on a selected project')
  const [action] = interactive
  assert.equal(action.kind, 'button')
  assert.equal(action.props.text, zh ? '管理' : 'Manage')
  assert.equal(typeof action.props.onPress, 'function')
  assert.ok(!action.props.disabled)
  for (const node of nodes) {
    const icon = node.kind === 'icon' ? node.literal : node.props.icon
    assert.doesNotMatch(icon ?? '', /plus|refresh|dots|more|folder-add/)
  }
  const visible = nodes
    .filter((n) => n !== action && n.kind !== 'icon')
    .flatMap((n) => [n.literal, n.props.text])
    .filter((s) => s != null)
  const badge = primary ? (zh ? '主要' : 'Primary') : zh ? '引用' : 'Reference'
  assert.deepEqual(visible, [
    zh ? '源文件夹（' + names.length + '）' : 'Source folders (' + names.length + ')',
    names[0],
    badge,
    ...names.slice(1),
  ])
  return { manage: () => h.invoke(action.props.onPress, {}) }
}

for (const contract of ['1.21', '1.22']) {
  test('Rune ' + contract + ' 首页仅在超过五行时显示滚动条，滚轮、拖动和项目切换保持同步', async () => {
    const folders = Array.from({ length: 7 }, (_, i) => row('ref' + i, 'D:\\src\\folder-' + i))
    const five = { ...second(), folders: [...second().folders, ...folders.slice(0, 4)] }
    const eight = { ...sample(), folders: [source, ...folders] }
    const h = await fixture({ contract, projects: [five, eight] })
    const view = () => {
      const nodes = h.nodes('home', root)
      const rail = nodes.find((n) => n.props.key === 'ocf-home-rail').props
      const thumb = nodes.find((n) => n.props.key === 'ocf-home-thumb').props
      const list = nodes.find((n) => n.kind === 'virtualList').props
      assert.deepEqual(
        nodes.filter((n) => n.props.onPress).map((n) => n.props.text),
        ['管理'],
      )
      return { rail, thumb, list }
    }
    const { rail, thumb, list } = view()
    assert.equal(list.count, 8)
    assert.equal(rail.h, 5 * list.estimatedRowHeight)
    assert.equal(thumb.h, (rail.h * 5) / 8)
    assert.equal(thumb.pin.top, 0)
    assert.ok(flatten(list.renderRow(7)).some((n) => n.literal === 'folder-6'))
    rail.onHover({ entered: true })
    assert.notEqual(view().thumb.fill, thumb.fill)
    rail.onHover({ entered: false })
    assert.equal(view().thumb.fill, thumb.fill)
    list.onScroll({ y: 1.5 * list.estimatedRowHeight })
    const travel = rail.h - thumb.h
    assert.equal(view().thumb.pin.top, travel / 2)
    const drag = (phase, y) => view().rail.onDrag({ phase, y })
    drag('down', travel / 2 + 6)
    assert.equal(view().thumb.pin.top, travel / 2)
    drag('move', rail.h + 10)
    assert.equal(view().list.scrollToIndex, 7)
    assert.equal(view().thumb.pin.top, travel)
    drag('move', -10)
    assert.equal(view().list.scrollToIndex, 0)
    drag('up', -10)
    assert.equal(view().thumb.pin.top, 0)
    assert.equal(view().thumb.fill, thumb.fill)
    list.onScroll({ y: list.estimatedRowHeight })
    assert.equal(view().list.scrollToIndex, undefined)
    assert.equal(view().thumb.pin.top, travel / 3)
    selectedHome(h, other, ['tools', 'folder-0', 'folder-1', 'folder-2', 'folder-3'])
    assert.equal(view().thumb.pin.top, 0)
    assert.equal(h.writes().length, 0)
  })
}

test('原生项目尚未分组时只预览目录名，管理预填完整路径和原生名称，取消后不写入', async () => {
  const h = await fixture({ projects: [], directory: other })
  h.env.nativeProjects = [
    { name: 'Portal', canonical: root },
    { name: 'Tools', canonical: other },
  ]
  const { manage } = selectedHome(h, root, ['主项目'])
  assert.deepEqual(
    h.calls.map((c) => c.method),
    ['catalog'],
  )
  await manage()
  assert.equal(h.field('project_name').Text(), 'Portal')
  assert.match(h.labels(0), /主项目.*主要/)
  assert.equal(h.calls.at(-1).options.directory, root)
  await h.press('取消')
  await selectedHome(h, other, ['tools']).manage()
  assert.equal(h.field('project_name').Text(), 'Tools')
  assert.equal(h.calls.at(-1).options.directory, other)
  await h.press('取消')
  assert.equal(h.writes().length, 0)
  assert.deepEqual(h.picks, [])
  assert.equal(h.processes.length, 0)
  assert.deepEqual(h.opened, [])
  assert.deepEqual(h.menus, [])
})

test('Home Manage preserves drafts per full path, including same-name repositories', async () => {
  const h = await fixture({ projects: [], locale: 'en-US', directory: other })
  const a = 'C:\\checkout one\\app',
    b = 'D:\\checkout two\\app'
  await selectedHome(h, a, ['app']).manage()
  h.field('project_name').SetText('Checkout A')
  h.env.paths = [frontend]
  await h.press('Add folders')
  h.dismiss()
  await selectedHome(h, b, ['app']).manage()
  assert.equal(h.field('project_name').Text(), 'app')
  assert.match(h.labels(), /Source folders\s+1/)
  assert.doesNotMatch(h.labels(), /frontend/)
  await h.press('Cancel')
  await selectedHome(h, a, ['app']).manage()
  assert.equal(h.field('project_name').Text(), 'Checkout A')
  await h.press('Save')
  assert.equal(h.writes().length, 1)
  assert.deepEqual(
    h.writes()[0].input.folders.map((r) => r.path),
    [a, frontend],
  )
  selectedHome(h, b, ['app'])
  await selectedHome(h, a, ['app', 'frontend']).manage()
  assert.equal(h.field('project_name').Text(), 'Checkout A')
  assert.match(h.labels(), /Source folders\s+2/)
})

test('首页未选项目且清单为空时只有一个新建入口，不使用上次会话目录', async () => {
  const h = await fixture({ projects: [], directory: root })
  const actions = h.nodes('home', '').filter((n) => n.props.onPress)
  assert.equal(actions.length, 1)
  const [add] = actions
  assert.equal(add.props.text, '新建本地项目')
  await h.invoke(add.props.onPress, {})
  assert.equal(h.field('project_name').Text(), '')
  assert.match(h.labels(), /源文件夹\s+0/)
  assert.deepEqual(
    h.calls.map((c) => c.method),
    ['catalog'],
  )
})

test('清单加载失败时仅保留重试，成功后恢复当前项目唯一管理入口', async () => {
  const h = await fixture()
  h.env.override = (c) => (c.method === 'catalog' ? { ok: false, error: '读取失败' } : undefined)
  await h.press('刷新本地项目', 'side')
  const actions = h.nodes('home', root).filter((n) => n.props.onPress)
  assert.equal(actions.length, 1)
  assert.equal(actions[0].props.text, '重试')
  h.env.override = undefined
  await h.invoke(actions[0].props.onPress, {})
  selectedHome(h, root, ['主项目', 'frontend', '产品 文档'])
  assert.equal(h.writes().length, 0)
})

test('选择主目录后按完整路径匹配，只展示源目录名及其顺序，清除选择后还原全部项目', async () => {
  const h = await fixture({ projects: [sample(), second()], directory: '' })
  const names = ['主项目', 'frontend', '产品 文档']
  selectedHome(h, root.replaceAll('\\', '/').toUpperCase() + '/', names)
  selectedHome(h, root + '-copy', ['主项目-copy'])
  await selectedHome(h, root, names).manage()
  assert.equal(h.field('project_name').Text(), 'Store')
  assert.equal(h.calls.at(-1).options.directory, root)
  await h.press('取消')
  assert.match(h.labels('home'), /本地项目.*新建本地项目.*Store.*Tools/)
  assert.doesNotMatch(h.labels('home'), /刷新本地项目|添加本地项目/)
  await h.press('Store', 'home')
  assert.deepEqual(h.opened, [{ directory: root, serverKey: 'local' }])
  assert.equal(h.writes().length, 0)
})

test('同组同名目录按路径消歧，其他目录只显示名称，管理仍指向主目录', async () => {
  const a = 'C:\\client\\Frontend'
  const b = 'D:\\admin\\frontend'
  const group = { ...sample(), folders: [row('site', a), row('admin', b), manual] }
  const h = await fixture({ projects: [group], locale: 'en-US', contract: '1.21' })
  selectedHome(h, a, [a, b, '产品 文档'])
  await selectedHome(h, b, [a, b, '产品 文档']).manage()
  assert.equal(h.calls.at(-1).options.directory, a)
  assert.equal(h.field('project_name').Text(), group.name)
  assert.deepEqual(h.menus, [])
  assert.equal(h.writes().length, 0)
})

test('唯一关联组按主目录顺序预览，管理直接编辑所属组，切换主要后原路径继续指向该组', async () => {
  const h = await fixture({ projects: [sample(), second()], directory: other })
  await selectedHome(h, frontend, ['主项目', 'frontend', '产品 文档']).manage()
  assert.equal(h.field('project_name').Text(), 'Store')
  assert.equal(h.calls.at(-1).options.directory, root)
  assert.match(h.labels(0), /主项目.*主要/)
  await h.press('设为主要', 1)
  await h.press('保存')
  assert.deepEqual(
    h.writes().map((c) => c.method),
    ['put'],
  )
  await selectedHome(h, root, ['frontend', '主项目', '产品 文档']).manage()
  assert.equal(h.calls.at(-1).options.directory, frontend)
  assert.equal(h.field('project_name').Text(), 'Store')
  assert.deepEqual(h.menus, [])
  assert.deepEqual(h.opened, [])
})

test('多组共享时仅管理按钮可打开选择菜单，选择、取消或新建都不会默认打开第一个组', async () => {
  const tools = second()
  tools.folders.push(web)
  const h = await fixture({ projects: [sample(), tools] })
  h.env.locale = 'en-US'
  selectedHome(h, frontend, ['frontend'], false)
  h.env.locale = 'zh-CN'
  const { manage } = selectedHome(h, frontend, ['frontend'], false)
  assert.equal(h.menus.length, 0)
  await manage()
  assert.equal(h.modal(), undefined)
  assert.equal(h.menus.length, 1)
  const options = h.menus[0].items.filter((i) => i.id)
  assert.deepEqual(options.map((i) => i.id).sort(), ['new', 'store', 'tools'])
  assert.equal(options.find((i) => i.id === 'new').title, '以此目录新建')
  assert.deepEqual(
    h.calls.map((c) => c.method),
    ['catalog'],
  )
  for (const group of [tools, sample()]) {
    assert.ok(options.find((i) => i.id === group.id).title.includes(group.name))
    h.env.choice = group.id
    await manage()
    assert.equal(h.field('project_name').Text(), group.name)
    assert.equal(h.calls.at(-1).options.directory, group.folders[0].path)
    await h.press('取消')
  }
  assert.equal(h.writes().length, 0)
  h.env.choice = 'new'
  await manage()
  assert.equal(h.field('project_name').Text(), 'frontend')
  assert.match(h.labels(0), /frontend.*主要/)
  assert.equal(h.calls.at(-1).options.directory, frontend)
  h.field('project_name').SetText('Client')
  await h.press('保存')
  assert.equal(h.writes().length, 1)
  const count = h.menus.length
  await selectedHome(h, frontend, ['frontend']).manage()
  assert.equal(h.menus.length, count, 'A matching primary must bypass the reference picker')
  assert.equal(h.field('project_name').Text(), 'Client')
  assert.equal(h.find('保存').disabled, true)
  assert.deepEqual(h.opened, [])
})

test('English follows the host locale in menus, editors and server errors', async () => {
  const h = await fixture({ locale: 'en-US' })
  assert.equal(h.command.title, 'Local project settings')
  h.env.choice = 'settings'
  await h.press('More actions for Store', 'side')
  assert.ok(h.menus[0].items.some((i) => i.title === 'Remove local project'))
  assert.match(h.labels(), /Edit project.*Project name.*Source folders/)
  h.field('project_name').SetText('New name')
  h.env.override = (c) => (c.method === 'put' ? { ok: false, error: '本地项目名称已存在。' } : undefined)
  await h.press('Save')
  assert.match(h.labels(), /A local project already uses this name/)
  assert.equal(h.field('project_name').Text(), 'New name')
  h.env.locale = 'zh-CN'
  h.services.I18n.Changed.Fire()
  assert.match(h.labels(), /编辑项目.*项目名称.*源文件夹/)
})

test('从首页创建本地项目，首行固定，多选自动去重，点击普通行名称编辑别名', async () => {
  const h = await fixture({ projects: [], directory: '' })
  await h.open()
  assert.equal(h.modal(), 'projects')
  await h.press('新建本地项目')
  assert.equal(h.find('保存').disabled, true)
  h.field('project_name').SetText('Store')
  h.env.paths = [root, frontend, docs, frontend.toUpperCase(), root]
  await h.press('添加文件夹')
  assert.equal(h.processes.length, 1)
  const command = h.processes[0]
  assert.ok(command.args.includes('-STA'))
  assert.ok(command.args.some((a) => a.includes('Multiselect=$true')))
  assert.ok([root, frontend, docs].every((p) => !command.args.join(' ').includes(p)))
  assert.match(h.labels(0), /主项目.*主要/)
  assert.doesNotMatch(h.labels(0), /移除引用|设为主要/)
  assert.match(h.labels(1), /设为主要/)
  assert.match(h.labels(), /源文件夹\s+3/)
  await h.press('frontend', 1)
  h.field('alias').SetText('web')
  h.field('description').SetText('Client pages')
  await h.press('产品 文档', 2)
  h.field('alias').SetText('docs')
  assert.equal(h.writes().length, 0)
  await h.press('保存')
  assert.deepEqual(
    h.writes().map((c) => c.method),
    ['put'],
  )
  assert.deepEqual(h.writes()[0].input, {
    name: 'Store',
    id: '',
    revision: '',
    folders: [row('主项目', root), web, manual],
  })
  assert.equal(h.modal(), 'projects')
  assert.match(h.labels(), /Store/)
  assert.match(h.labels('side'), /Store/)
  assert.equal(h.confirmations.length, 0)
})

test('添加时取消多选不再弹窗，空白项目无写入，重名校验阻止保存', async () => {
  const h = await fixture({ projects: [] })
  await h.press('新建本地项目', 'side')
  h.env.paths = []
  await h.press('添加文件夹')
  assert.equal(h.find('保存').disabled, true)
  assert.equal(h.picks.length, 0)
  h.env.paths = [root, frontend]
  await h.press('添加文件夹')
  assert.equal(h.field('project_name').Text(), '主项目')
  await h.press('frontend', 1)
  h.field('alias').SetText('主项目')
  await h.press('保存')
  assert.match(h.labels(), /别名.*使用/)
  assert.equal(h.writes().length, 0)
})

test('多选不可用时退回单选，支持更换、隐藏、显示目录、移除及撤销', async () => {
  const h = await fixture({ projects: [] })
  await h.open()
  h.env.processError = true
  h.env.single = frontend
  await h.press('添加文件夹')
  assert.equal(h.picks.length, 1)
  await h.press('frontend', 1)
  await h.press('在文件管理器中显示', 1)
  assert.deepEqual(h.reveals, [frontend])
  h.env.single = docs
  await h.press('更换文件夹', 1)
  assert.equal(h.picks.length, 2)
  assert.equal(h.processes.length, 1)
  await h.press('在 @ 列表中显示', 1)
  await h.press('移除引用', 1)
  assert.match(h.labels(), /源文件夹\s+1/)
  assert.ok(!h.nodes().some((n) => n.props.key === 'ocf-ref-1'))
  await h.press('撤销')
  assert.match(h.labels(1), /产品 文档.*隐藏/)
  await h.press('保存')
  assert.deepEqual(h.writes()[0].input.folders[1], { ...row('frontend', docs), hidden: true })
})

test('粘贴路径支持引号、中文、CRLF，按 Esc 后恢复，提交前不会执行进程', async () => {
  const h = await fixture({ projects: [] })
  const paths = ' "' + docs + '"\r\n\r\n ' + frontend + '\n"' + frontend + '"\n' + root
  await h.open()
  await h.press('粘贴路径')
  h.field('paths').SetText(paths)
  h.dismiss()
  await h.open()
  assert.equal(h.field('paths').Text(), paths)
  assert.equal(h.writes().length, 0)
  await h.press('加入列表')
  await h.press('保存')
  assert.deepEqual(h.writes()[0].input.folders, [
    row('主项目', root),
    row('产品-文档', docs),
    row('frontend', frontend),
  ])
  assert.equal(h.processes.length, 0)
  assert.equal(h.picks.length, 0)
})

test('高级设置的共享引用先确认，取消保留编辑，确认仅写入项目配置', async () => {
  const h = await fixture()
  h.env.paths = [other, frontend, docs]
  await h.open()
  assert.doesNotMatch(h.labels(), /项目共享/)
  await h.press('高级设置')
  await h.press('项目共享')
  await h.press('添加文件夹')
  h.env.confirm = false
  await h.press('保存')
  assert.equal(h.writes().length, 0)
  assert.ok(h.confirmations[0].body.includes(root + '\\opencode.jsonc'))
  h.env.confirm = true
  await h.press('保存')
  assert.equal(h.writes().length, 1)
  assert.equal(h.writes()[0].method, 'save')
  assert.deepEqual(h.writes()[0].input, {
    scope: 'project',
    root,
    revision: 'shared-' + root,
    entries: [row('tools', other)],
  })
})

test('远程工作区和非内置的本机服务不读取目录，不显示插件入口', async () => {
  for (const server of ['https://remote.invalid', 'http://127.0.0.1:8001']) {
    const h = await fixture({ server })
    assert.equal(h.command.enabled(), false)
    for (const entry of Object.keys(endpoint)) assert.deepEqual(h.nodes(entry), [])
    await h.open()
    assert.equal(h.calls.length, 0)
    assert.equal(h.picks.length + h.processes.length, 0)
  }
})

test('侧栏更多操作支持显示与移除，取消时保留，确认后只删除指定分组', async () => {
  const h = await fixture({ projects: [sample(), second()] })
  const more = () => h.press('Store 的更多操作', 'side')
  h.env.choice = 'reveal'
  await more()
  assert.deepEqual(h.reveals, [root])
  assert.deepEqual(h.menus[0].items.map((i) => i.id).filter(Boolean), [
    'start',
    'settings',
    'reveal',
    'remove',
  ])
  h.env.choice = 'remove'
  h.env.confirm = false
  await more()
  assert.equal(h.writes().length, 0)
  assert.match(h.labels('side'), /Store/)
  assert.ok(h.confirmations[0].destructive)
  h.env.confirm = true
  await more()
  assert.deepEqual(
    h.writes().map((c) => [c.method, c.input]),
    [['forget', { id: 'store', revision: 'r1' }]],
  )
  assert.doesNotMatch(h.labels('side'), /Store/)
  assert.match(h.labels('side'), /Tools/)
})

test('主目录失效阻止打开草稿，引用失效仍允许取消关联', async () => {
  const h = await fixture({ directory: '' })
  h.location(root).rootStatus = '文件夹不存在'
  await h.press('Store', 'home')
  assert.equal(h.opened.length, 0)
  assert.match(h.messages.flat().join(' '), /无法打开主目录.*文件夹不存在/)
  h.location(root).rootStatus = ''
  h.env.directory = root
  h.env.status = { [docs]: { status: '文件夹不存在' } }
  await h.open()
  assert.match(h.labels(2), /文件夹不存在/)
  await h.press('移除引用', 2)
  await h.press('保存')
  assert.deepEqual(h.writes()[0].input.folders, [source, web])
})

const moveLabel = '同时将当前会话移到新主目录'
async function promote(h, move = false) {
  await h.open()
  await h.press('设为主要', 1)
  assert.match(h.labels(0), /frontend.*主要/)
  assert.match(h.labels(1), /主项目.*@api/)
  if (move) await h.press(moveLabel)
}
test('切换主要文件夹默认不迁移已有会话，按新主目录打开草稿', async () => {
  const h = await fixture()
  await promote(h)
  assert.equal(h.find(moveLabel).checked, false)
  await h.press('保存')
  assert.equal(h.confirmations.length, 0)
  assert.deepEqual(
    h.writes().map((c) => c.method),
    ['put'],
  )
  const saved = h.writes()[0]
  assert.equal(saved.options.directory, frontend)
  assert.deepEqual(saved.input.folders, [web, source, manual])
  assert.equal(h.env.directory, root)
  await h.press('Store', 'side')
  assert.deepEqual(h.opened, [{ directory: frontend, serverKey: 'local' }])
})

test('项目的本机引用只在当前主目录中显示，切换后再次打开原目录不带入引用', async () => {
  const h = await fixture({ contract: '1.21' })
  await promote(h)
  await h.press('保存')
  await h.open()
  assert.match(h.labels(), /源文件夹\s+1/)
  assert.doesNotMatch(h.labels(), /frontend|产品 文档/)
  await h.press('取消')
  h.env.directory = frontend
  await h.open()
  assert.equal(h.field('project_name').Text(), 'Store')
  assert.match(h.labels(), /源文件夹\s+3/)
  assert.match(h.labels(1), /主项目.*@api/)
  assert.match(h.labels(2), /产品 文档.*@docs/)
  assert.deepEqual(
    h.writes().map((call) => call.method),
    ['put'],
  )
})

test('迁移需要勾选、二次确认和回读成功，先保存项目再对原会话发起一次移动', async () => {
  const h = await fixture()
  await promote(h, true)
  h.env.confirm = false
  await h.press('保存')
  assert.equal(h.writes().length, 0)
  assert.equal(h.confirmations[0].title, '同时移动当前会话？')
  assert.ok([root, frontend].every((p) => h.confirmations[0].body.includes(p)))
  h.env.confirm = true
  await h.press('保存')
  assert.deepEqual(
    h.writes().map((c) => c.method),
    ['put', 'switchSession'],
  )
  const move = h.writes()[1]
  assert.equal(move.options.directory, root)
  assert.deepEqual(move.input, { id: 'store', revision: 'r2', sessionID: 'main', from: root, to: frontend })
  assert.equal(h.env.directory, frontend)
  assert.equal(h.modal(), undefined)
})

test('忙碌会话、子会话、空白草稿以及不相关的会话不提供迁移选项', async () => {
  for (const flags of [{ busy: true }, { parentId: 'parent' }, { draft: true }, { directory: other }]) {
    const h = await fixture()
    Object.assign(h.env, flags)
    h.env.choice = 'settings'
    await h.press('Store 的更多操作', 'side')
    await h.press('设为主要', 1)
    assert.ok(!h.labels().includes(moveLabel))
    assert.equal(h.writes().length, 0)
  }
})

test('主目录被其他项目占用、保存冲突、引用未生效和会话迁移失败分别处理', async () => {
  const taken = await fixture({ projects: [sample(), second()] })
  await taken.open()
  await taken.press('主项目', 0)
  taken.env.single = other
  await taken.press('更换文件夹', 0)
  await taken.press('保存')
  assert.match(taken.labels(), /属于其他项目/)
  assert.equal(taken.writes().length, 0)
  for (const failure of ['put', 'inactive', 'switchSession']) {
    const h = await fixture()
    await promote(h, true)
    if (failure === 'inactive') h.env.status = { [root]: { active: false } }
    else h.env.override = (call) => (call.method === failure ? { ok: false, error: '验证失败' } : undefined)
    await h.press('保存')
    assert.equal(h.modal(), 'manager')
    assert.equal(h.env.directory, root)
    assert.deepEqual(
      h.writes().map((c) => c.method),
      failure === 'switchSession' ? ['put', 'switchSession'] : ['put'],
    )
    if (failure === 'put') {
      assert.match(h.labels(), /验证失败/)
      assert.equal(h.env.projects[0].revision, 'r1')
    } else {
      assert.equal(h.env.projects[0].folders[0].path, frontend)
      assert.match(h.labels(), failure === 'inactive' ? /引用未生效/ : /项目已保存。验证失败/)
    }
  }
})

test('并发冲突保留编辑，刷新后使用新版本，保存中防重且不会跟随其他标签页切换目标', async () => {
  const h = await fixture()
  await h.open()
  h.field('project_name').SetText('Updated')
  h.env.override = (c) =>
    c.method === 'put' ? { ok: false, error: '项目已在其他窗口更改，请刷新后重试。' } : undefined
  await h.press('保存')
  assert.match(h.labels(), /其他窗口更改/)
  assert.equal(h.field('project_name').Text(), 'Updated')
  h.env.projects[0].revision = 'latest'
  h.env.override = undefined
  await h.press('刷新')
  h.field('project_name').SetText('Retry')
  const hold = Promise.withResolvers()
  const save = h.find('保存').onPress
  h.env.override = async (c) => {
    if (c.method === 'put') await hold.promise
  }
  const writing = h.invoke(save, {})
  assert.equal(h.find('保存').disabled, true)
  h.env.directory = other
  await h.invoke(save, {})
  hold.resolve()
  await writing
  assert.deepEqual(
    h.writes().map((c) => [c.input.revision, c.options.directory]),
    [
      ['r1', root],
      ['latest', root],
    ],
  )
})

test('草稿依项目隔离，按 Esc 保留未保存编辑，发生版本冲突时不覆盖新内容', async () => {
  const h = await fixture({ projects: [sample(), second()] })
  await h.open()
  await h.press('frontend', 1)
  h.field('description').SetText('draft')
  h.dismiss()
  h.env.directory = other
  await h.open()
  assert.equal(h.field('project_name').Text(), 'Tools')
  assert.doesNotMatch(h.labels(), /frontend/)
  h.dismiss()
  h.env.directory = root
  await h.open()
  assert.equal(h.field('description').Text(), 'draft')
  h.dismiss()
  h.env.projects[0].name = 'Renamed'
  await h.open()
  assert.equal(h.field('project_name').Text(), 'Renamed')
  assert.match(h.labels(), /项目已更新/)
  assert.equal(h.writes().length, 0)
})

test('关闭后的慢读取不会重开窗口或覆盖随后打开的另一个项目', async () => {
  const h = await fixture({ projects: [sample(), second()] })
  const hold = Promise.withResolvers()
  h.env.override = async (c) => {
    if (c.method === 'list' && c.options.directory === root) await hold.promise
  }
  const first = h.open()
  h.dismiss()
  h.env.directory = other
  await h.open()
  h.field('project_name').SetText('Active')
  hold.resolve()
  await first
  assert.equal(h.field('project_name').Text(), 'Active')
  assert.equal(h.writes().length, 0)
})

test('共享目录按需导入本地，其他配置中的引用保持只读', async () => {
  const h = await fixture()
  h.location(root).project.entries = [active(row('tools', other))]
  h.location(root).inherited = [{ name: 'shared', path: 'D:\\Shared', git: true }]
  await h.open()
  await h.press('高级设置')
  assert.match(h.labels(), /其他只读引用/)
  await h.press('导入共享目录')
  assert.equal(h.writes().length, 0)
  await h.press('保存')
  assert.deepEqual(
    h.writes().map((c) => c.method),
    ['put'],
  )
  assert.deepEqual(h.writes()[0].input.folders, [source, web, manual, row('tools', other)])
})

test('迁移确认后活动会话改变，保留已保存的分组且不向其他会话发送迁移请求', async () => {
  const h = await fixture({ contract: '1.21' })
  await promote(h, true)
  h.env.override = (c) => {
    if (c.method === 'put') h.env.sessionId = 'other-session'
  }
  await h.press('保存')
  assert.deepEqual(
    h.writes().map((c) => c.method),
    ['put'],
  )
  assert.equal(h.env.projects[0].folders[0].path, frontend)
  assert.match(h.labels(), /项目已保存.*活动会话已变化/)
})

test('主目录不可访问时仍可在本地项目设置中删除失效分组，失败时不误报成功', async () => {
  const h = await fixture({ projects: [sample(), second()] })
  h.env.override = (c) =>
    ['list', 'forget'].includes(c.method) ? { ok: false, error: '目录不可用' } : undefined
  h.env.choice = 'settings'
  await h.press('Store 的更多操作', 'side')
  assert.match(h.labels(), /主目录不可用/)
  await h.press('移除本地项目')
  assert.equal(h.modal(), 'manager')
  assert.match(h.labels('side'), /Store/)
  assert.equal(h.messages.at(-1)[0], 'error')
  h.env.override = undefined
  await h.press('移除本地项目')
  assert.equal(h.modal(), undefined)
  assert.doesNotMatch(h.labels('side'), /Store/)
  assert.match(h.labels('side'), /Tools/)
})
