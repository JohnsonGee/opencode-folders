// Deterministic screenshots of the actual plugin using a throwaway Windows project.
import { run } from './host.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
const english = process.argv.includes('--english')
const text = (zh, en) => (english ? en : zh)
await run(
  async ({ p, api, rpc, shot, waitFor }) => {
    const nodes = async () => (await rpc('ui.snapshot')).nodes
    async function click(f) {
      const el = await waitFor(async () => (await nodes()).find(f), Boolean, 4500)
      await rpc('ui.focus', { target: el.element })
      await delay(275)
    }
    await click((n) => n.role === 'button' && /^启用$|^Enable( plugin)?$/.test(n.label))
    await delay(500)
    await click((n) => n.id === 'home' || (n.role === 'button' && n.label === text('主页', 'Home')))
    await delay(350)
    const project = text('在线商城', 'Storefront')
    const allProjects = (n) => n.role === 'button' && n.label === text('全部本地项目', 'All local projects')
    if ((await nodes()).some(allProjects)) await click(allProjects)
    await click((n) => n.role === 'button' && n.label === text('新建本地项目', 'New local project'))
    const names = [
      'store-api',
      'store-web',
      'store-portal',
      'store-mobile',
      'store-components',
      'store-docs',
      'store-tests',
      'store-tools',
    ]
    if (process.argv.includes('--overflow'))
      names.push(
        'checkout-sandbox',
        'shared-ui',
        'another-very-long-folder-name-containing-extra-words-for-testing',
      )
    const dirs = names.map((name) => p(name))
    for (const dir of dirs) await mkdir(dir, { recursive: true })
    await click((n) => n.role === 'button' && n.label === text('粘贴路径', 'Paste paths'))
    await waitFor(
      () => rpc('ui.state'),
      (s) => s.focused.editor,
    )
    await rpc('ui.type', { text: dirs.join('\n') })
    await click((n) => n.role === 'button' && n.label === text('加入列表', 'Add to list'))
    await click((n) => n.id === 'project_name')
    await rpc('ui.press', { key: 'a', modifiers: { ctrl: true } })
    await rpc('ui.type', { text: project })
    await delay(220)
    await click((n) => n.role === 'button' && n.label === text('保存', 'Save'))
    await waitFor(
      async () => (await api('reference', undefined, dirs[0])).data,
      (rows) => rows.length === names.length - 1,
    )
    await delay(3100)
    await click(
      (n) => n.role === 'button' && n.label === text(project + ' 的更多操作', 'More actions for ' + project),
    )
    await shot('project-menu')
    await click(
      (n) =>
        (n.role === 'menuitem' && n.label === text('本地项目设置', 'Local project settings')) ||
        (n.role === 'button' && n.label === text('本地项目设置', 'Local project settings')),
    )
    await delay(430)
    const state = await rpc('ui.state')
    const row = state.elements.find((n) => n.id.includes('ocf-ref-1/') && n.focusable)
    if (row) await rpc('ui.mouse', { action: 'move', x: row.x + 10, y: row.y + row.height / 2 })
    else await rpc('ui.mouse', { action: 'move', x: 518, y: 317 })
    const edit = await shot('edit-project')
    assert(edit.some((n) => n.label === names[0]))
    assert(edit.some((n) => n.label === names[1]))
    await click((n) => n.label === text('设为主要', 'Set as primary'))
    const after = await shot('promote')
    assert(after.some((n) => n.label?.includes('store-web')))
    console.log('PASS source folder layout, hover actions and primary switch')
  },
  { clean: true },
)
