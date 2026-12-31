// OpenCode 2.7.0 Home regression. Run with --trust and optionally --english, --dark or --fast.
// Select real project rows on Home. No catalog seeding or model calls.
import { run } from './host.mjs'
import assert from 'node:assert/strict'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'

const has = (option) => process.argv.includes(option)
const t = (zh, en) => (has('--english') ? en : zh)
assert(
  has('--trust') && !has('--host') && !has('--v26'),
  'Use node test/rune/home-selection.mjs --trust with OpenCode 2.7.0',
)

await run(
  async ({ project, folders, api, rpc, shot, waitFor, restart, p }) => {
    const [a, b, extra] = [project, ...folders]
    const tree = async () => (await rpc('ui.snapshot')).nodes
    const wait = async (check, description, timeout = 5000) => {
      try {
        return await waitFor(tree, check, timeout)
      } catch {
        throw new Error('Missing ' + description)
      }
    }
    const click = async (match, description) => {
      const nodes = await wait((ns) => ns.some(match), description)
      const n = nodes.find(match)
      await rpc('ui.focus', { target: n.element })
      await delay(240)
    }
    const button = (label) => (n) => n.role === 'button' && n.label === label
    const approve = async () => {
      const nodes = await tree()
      if (!nodes.some((n) => n.id === 'plugin-trust-card')) return
      assert(nodes.some((n) => n.label?.includes('opencode-folders')))
      await click(
        (n) => n.role === 'button' && /^(启用|Enable( plugin)?)$/.test(n.label),
        'enable fixture plugin',
      )
      await delay(440)
    }
    const home = async () => {
      if (!(await tree()).some((n) => n.id === 'home-page')) await click((n) => n.id === 'home', 'Home')
      await wait((ns) => ns.some((n) => n.id === 'home-projects-list'), 'built-in project list')
    }
    const nativeRow = (dir) => (n) =>
      n.role === 'button' && n.parent?.startsWith('hp-') && n.parent.endsWith('-' + dir)
    const selected = (nodes, dir) =>
      nodes.some((n) => n.id === 'search-input' && n.label?.includes(path.basename(dir)))
    const selectProject = async (dir) => {
      if (!selected(await tree(), dir)) await click(nativeRow(dir), 'built-in row ' + path.basename(dir))
      await wait((nodes) => selected(nodes, dir), 'active project ' + path.basename(dir))
    }
    const childrenOf = (nodes, root) => {
      // Only match the plugin's own surface. The same directory name also occurs in the
      // native project list, session rows, search placeholder and recent toasts.
      const ids = new Set([root])
      return nodes.filter((n) => {
        if (!ids.has(n.parent)) return false
        ids.add(n.id)
        return true
      })
    }
    const panel = (nodes) => childrenOf(nodes, 'plugin-home-main')
    const manageLabel = t('管理', 'Manage')
    const primary = t('主要', 'Primary')
    const homeCard = async (dir, paths = [dir]) => {
      const title = t('源文件夹（' + paths.length + '）', 'Source folders (' + paths.length + ')')
      const names = paths.map((folder) => path.basename(folder))
      const nodes = await wait(
        (ns) => {
          const card = panel(ns)
          return (
            selected(ns, dir) && card.some((n) => n.label === title) && card.some((n) => n.label === names[0])
          )
        },
        title + ' for ' + path.basename(dir) + ' with primary folder ' + names[0],
      )
      const card = panel(nodes)
      assert(!card.some((n) => n.id === 'ocf-home-rail'), 'Up to five rows need no scrollbar')
      // Check the labelled actions and the input targets independently. Empty labels on
      // an icon or a focusable row must not hide an extra control from the regression.
      const actions = card.filter((n) => n.role === 'button')
      assert.deepEqual(
        actions.map((n) => n.label),
        [manageLabel],
      )
      const targets = new Set(card.map((n) => n.id))
      const { elements } = await rpc('ui.state')
      assert.deepEqual(
        elements
          .filter((e) => targets.has(e.id) && (e.clickable || e.focusable || e.editor))
          .map((e) => e.id),
        [actions[0].id],
      )
      const text = (ns) => ns.filter((n) => n.role === 'text').map((n) => n.label)
      const rows = card.filter((n) => /^ocf-home-folder-\d+$/.test(n.id))
      assert.deepEqual(
        rows.map((n) => n.id),
        names.map((_, i) => 'ocf-home-folder-' + i),
      )
      for (const [i, row] of rows.entries()) {
        assert.deepEqual(text(childrenOf(card, row.id)), i === 0 ? [names[0], primary] : [names[i]])
      }
      // Reject old catalog actions, paths, aliases, badges and any stray second primary.
      assert.deepEqual(
        card.filter((n) => n.label && n.label !== manageLabel).map((n) => n.label),
        [title, names[0], primary, ...names.slice(1)],
      )
      return actions[0]
    }
    const row = (i, dir) => (n) => n.parent === 'ocf-ref-' + i && button(path.basename(dir))(n)
    const openSettings = async (dir, paths, shotName, visiblePaths = paths) => {
      const manage = await homeCard(dir, visiblePaths)
      await rpc('ui.focus', { target: manage.element })
      await wait(
        (nodes) => nodes.some((n) => n.id === 'project_name') && nodes.some(row(0, paths[0])),
        'prefilled project',
      )
      await delay(450)
      const nodes = await shot(shotName)
      assert(nodes.some((n) => n.parent === 'ocf-ref-0' && n.label === primary))
      assert.equal(nodes.filter((n) => /^ocf-ref-\d+$/.test(n.id)).length, paths.length)
      paths.forEach((entry, i) => assert(nodes.some(row(i, entry)), path.basename(entry)))
    }
    const esc = async () => {
      await rpc('ui.press', { key: 'Escape' })
      await wait(
        (nodes) => nodes.some((n) => n.id === 'home-page') && !nodes.some((n) => n.id === 'project_name'),
        'return to Home',
      )
    }
    const save = async () => {
      await click(button(t('保存', 'Save')), 'Save')
      await wait(
        (nodes) => nodes.some((n) => n.id === 'home-page') && !nodes.some((n) => n.id === 'project_name'),
        'saved editor to close',
      )
    }
    const append = async (dir, ...others) => {
      const index = (await tree()).filter((n) => /^ocf-ref-\d+$/.test(n.id)).length
      await click(button(t('粘贴路径', 'Paste paths')), 'Paste paths')
      await waitFor(
        () => rpc('ui.state'),
        (s) => s.focused.editor,
      )
      await rpc('ui.type', { text: [dir, ...others].join('\n') })
      await click(button(t('加入列表', 'Add to list')), 'Add to list')
      await wait((ns) => ns.some(row(index, dir)), 'additional folder')
    }
    const refs = async (dir, expected) => {
      await waitFor(
        async () => (await api('reference', undefined, dir)).data.map((r) => r.path),
        (paths) => paths.length === expected.length && expected.every((path, i) => path === paths[i]),
      )
    }
    const catalog = async () => {
      const { output } = await api('rpc/opencode-folders/catalog', { input: {} })
      assert(output.ok, output.error)
      return output.projects
    }
    try {
      await approve()
      const sessions = []
      for (const directory of [a, b]) {
        const title = 'Home ' + path.basename(directory)
        const { data } = await api('session', { title, location: { directory } }, directory)
        assert.equal(data.location.directory, directory)
        sessions.push(data)
      }
      assert.notEqual(sessions[0].projectID, sessions[1].projectID)
      await restart()
      await approve()
      await home()
      if (!(await tree()).some(nativeRow(b))) {
        if (selected(await tree(), a)) await click(nativeRow(a), 'clear native project selection')
        await shot('all-sessions')
        await click((n) => n.label === sessions[1].title, 'session B')
        await delay(400)
        await home()
      }
      await wait(
        (ns) => ns.some(nativeRow(a)) && ns.some(nativeRow(b)),
        'two independent native project rows',
      )
      for (const dir of [a, b]) {
        if (selected(await tree(), dir)) await click(nativeRow(dir), 'clear native project selection')
      }
      const empty = panel(await shot('native-list'))
      assert.deepEqual(
        empty.filter((n) => n.role === 'button').map((n) => n.label),
        [t('新建本地项目', 'New local project')],
      )
      await selectProject(b)
      await shot('selected-b')
      await openSettings(b, [b], 'prefilled-b')
      await append(extra)
      await click(button(t('取消', 'Cancel')), 'cancel changes')
      await click(button(t('放弃修改', 'Discard')), 'discard changes')
      await homeCard(b)
      assert.deepEqual(await catalog(), [])
      await openSettings(b, [b], 'discarded-b')
      await esc()
      await selectProject(a)
      await shot('selected-a')
      assert.deepEqual(await catalog(), [])
      await openSettings(a, [a], 'prefilled-a')
      await append(extra)
      await esc()
      await selectProject(b)
      await openSettings(b, [b], 'isolated-b')
      await esc()
      assert.deepEqual(await catalog(), [])
      await refs(a, [])
      await refs(b, [])
      console.log('PASS switching native projects and dismissing the editor writes nothing')
      await selectProject(a)
      // While editing has been dismissed, the Home list must still reflect the saved state.
      await openSettings(a, [a, extra], 'restored-draft-a', [a])
      await save()
      const [saved] = await catalog()
      assert.equal(saved.name, path.basename(a))
      assert.deepEqual(
        saved.folders.map((r) => r.path),
        [a, extra],
      )
      await refs(a, [extra])
      await refs(b, [])
      await homeCard(a, [a, extra])
      await shot('saved-a')
      await selectProject(b)
      await openSettings(b, [b], 'after-save-b')
      await esc()
      await selectProject(a)
      await openSettings(a, [a, extra], 'after-save-a')
      await esc()
      assert.deepEqual(await catalog(), [saved])
      await click((n) => n.id === 'r-' + sessions[0].id, 'open the original session on A')
      await click((n) => n.id === 'prompt', 'session prompt')
      const [ref] = (await api('reference', undefined, a)).data
      await rpc('ui.type', { text: '@' + ref.name })
      const mention = (n) =>
        n.id === 'mention-reference:' + extra && n.role === 'option' && n.label === '@' + ref.name
      await wait((ns) => ns.some(mention), 'live reference suggestion in session A')
      await shot('mentions-a')
      await click(mention, 'select reference')
      await wait((ns) => !ns.some((n) => n.id === 'mentions'), 'closed mention picker')
      console.log('PASS Home shows folder names in order, a single primary badge and one Manage action')
      await restart()
      await approve()
      await home()
      await selectProject(a)
      await homeCard(a, [a, extra])
      await shot('reopened-a')
      await openSettings(a, [a, extra], 'reopened-editor-a')
      await click(row(1, extra), 'expand second folder')
      await click(button(t('设为主要', 'Set as primary')), 'Set as primary')
      await wait((ns) => ns.some(row(0, extra)), 'new primary folder')
      await save()
      await refs(a, [])
      await refs(extra, [a])
      await refs(b, [])
      const [updated] = await catalog()
      assert.equal(updated.id, saved.id)
      assert.deepEqual(
        updated.folders.map((r) => r.path),
        [extra, a],
      )
      await selectProject(b)
      await homeCard(b)
      await selectProject(a)
      await homeCard(a, [extra, a])
      await shot('linked-a')
      await openSettings(a, [extra, a], 'linked-editor-a')
      await esc()
      for (const s of sessions) {
        const { data } = await api('session/' + s.id)
        assert.equal(data.location.directory, s.location.directory)
      }
      for (const dir of [a, b, extra])
        for (const config of ['opencode.jsonc', 'opencode.json']) assert(!existsSync(path.join(dir, config)))
      console.log(
        'PASS native project A still resolves the same local project after restart and a primary-folder change',
      )

      // Use Manage to cross the five-row boundary on the other native project.
      const added = ['api', 'docs', 'mobile', 'portal', 'components', 'tests', 'utilities'].map((s) => p(s))
      for (const dir of added) await mkdir(dir)
      const five = [b, ...added.slice(0, 4)]
      await selectProject(b)
      await openSettings(b, [b], 'folder-list-editor')
      await append(...added.slice(0, 4))
      await save()
      await homeCard(b, five)
      await shot('five-folders')
      await openSettings(b, five, 'five-folders-editor')
      await append(...added.slice(4))
      await save()
      const visible = async (names, screenshot) => {
        const labels = (ns) =>
          panel(ns)
            .filter((n) => n.role === 'text')
            .map((n) => n.label)
        const ns = await wait((ns) => names.every((name) => labels(ns).includes(name)), screenshot)
        const list = panel(ns)
        assert(list.some((n) => n.id === 'ocf-home-thumb'))
        assert(list.some((n) => n.label === t('源文件夹（8）', 'Source folders (8)')))
        assert.deepEqual(
          list.filter((n) => n.role === 'button').map((n) => n.label),
          [manageLabel],
        )
        const header = (await rpc('ui.state')).elements.find((n) => n.id === 'ocf-home-manage')
        await shot(screenshot)
        return { right: header.x + header.width, bottom: header.y + header.height }
      }
      const first = five.map((dir) => path.basename(dir))
      const last = added.slice(-5).map((dir) => path.basename(dir))
      const header = await visible(first, 'eight-folders')
      const mouse = async (action, x, y, params = {}) => {
        await rpc('ui.mouse', { action, x, y, ...params })
        await delay(90)
      }
      // Align with the right edge of Manage, grab the thumb and drag it to the end.
      const x = header.right - 7
      const y = header.bottom + 56
      await mouse('move', x, y)
      await shot('scrollbar-hover')
      await mouse('down', x, y, { button: 'left' })
      await mouse('move', x, y + 26)
      await mouse('move', x, y + 70)
      await mouse('up', x, y + 70, { button: 'left' })
      assert.deepEqual(await visible(last, 'drag-end'), header)
      await mouse('move', x - 180, y)
      for (let i = 0; i < 3; i++) await mouse('scroll', x - 180, y, { direction: 'up' })
      assert.deepEqual(await visible(first, 'wheel-top'), header)
      for (let i = 0; i < 3; i++) await mouse('scroll', x - 180, y, { direction: 'down' })
      assert.deepEqual(await visible(last, 'wheel-end'), header)
      await mouse('move', x, y + 70)
      for (let i = 0; i < 3; i++) await mouse('scroll', x, y + 70, { direction: 'up' })
      assert.deepEqual(await visible(first, 'rail-wheel-top'), header)
      await mouse('down', x, y, { button: 'left' })
      await mouse('move', x, y + 70)
      await mouse('up', x, y + 70, { button: 'left' })
      assert.deepEqual(await visible(last, 'drag-again'), header)
      await selectProject(a)
      await homeCard(a, [extra, a])
      await selectProject(b)
      await visible(first, 'scroll-reset')
      await refs(b, added)
      console.log('PASS five and eight folders, drag, wheel, fixed header and project switching')
    } catch (error) {
      await shot('failure').catch(() => {})
      throw error
    }
  },
  { repositories: true, clean: true },
)
