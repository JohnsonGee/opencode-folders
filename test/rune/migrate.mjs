// Rune Drive regression test, runs only against host.mjs's isolated profile and loopback service.
// Point RUNE_BUILD_ROOT at a build of the plugin. Use --trust, --v26 and --fast as in host.mjs.
import { run } from './host.mjs'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
const has = (arg) => process.argv.includes(arg)
await run(
  async ({ rpc, api, shot, waitFor, restart, project, folders }) => {
    const tree = async () => (await rpc('ui.snapshot')).nodes
    const pick = async (match) => {
      const candidates = (await tree()).filter((n) =>
        typeof match === 'string' ? n.id === match : n.label && match.test(n.label),
      )
      return (
        candidates.find((n) => ['button', 'menuitem', 'option', 'tab', 'checkbox'].includes(n.role)) ??
        candidates[0]
      )
    }
    const click = async (match) => {
      const row = await waitFor(() => pick(match), Boolean, 2200).catch(() => {
        throw Error('Missing ' + match)
      })
      await rpc('ui.focus', { target: row.element })
      await delay(240)
    }
    const approve = async () => {
      if (await pick('plugin-trust-card')) {
        assert(has('--trust') && (await tree()).some((n) => n.label?.includes('opencode-folders')))
        await click(/^启用$/)
        await delay(550)
      }
    }
    const raw = async (method, input, dir = project) => {
      const reply = (await api('rpc/opencode-folders/' + method, { input }, dir)).output
      assert(reply.ok, reply.error)
      assert(!reply.warning, reply.warning)
      return reply
    }
    const row = (name, path) => ({ name, path, description: '', hidden: false })
    const target = folders[0]
    const title = '主目录迁移验收'
    try {
      await approve()
      const { group } = await raw('put', {
        id: '',
        revision: '',
        name: '联调项目',
        folders: [row('server', project), row('web', target)],
      })
      const info = (await api('session', { title, location: { directory: project } })).data
      const get = async () => (await api('session/' + info.id)).data
      assert.equal((await get()).location.directory, project)
      await restart()
      await approve()
      await shot('draft')
      if (!(await pick(new RegExp('^' + title + '$')))) {
        await click((await pick('home')) ? 'home' : 'search')
        await delay(460)
        await shot('home')
      }
      await click(new RegExp('^' + title + '$'))
      await shot('session')
      await click(/^联调项目 的更多操作$/)
      await click(/^本地项目设置$/)
      await shot('settings')
      if (!(await pick(/^设为主要$/))) await click(/^frontend$/)
      await click(/^设为主要$/)
      await shot('primary')
      await click(/^同时将当前会话移到新主目录$/)
      await shot('checked')
      await click(/^保存$/)
      await waitFor(() => pick(/^保存并移动$/), Boolean, 6500)
      await shot('confirm')
      assert.equal((await get()).location.directory, project)
      await click(/^取消$/)
      await waitFor(() => pick(/^保存$/), Boolean, 6500)
      await shot('cancelled')
      assert.equal((await get()).location.directory, project)
      assert.equal(
        (await raw('catalog', {})).projects.find((g) => g.id === group.id).revision,
        group.revision,
      )
      await click(/^保存$/)
      await waitFor(() => pick(/^保存并移动$/), Boolean, 6500)
      await click(/^保存并移动$/)
      await waitFor(get, (x) => x.location.directory === target, 4200)
      await delay(520)
      const result = await shot('moved')
      assert(result.some((n) => n.label === 'frontend'))
      const moved = await get()
      assert.equal(moved.id, info.id)
      assert.notEqual(moved.projectID, info.projectID)
      assert.equal(moved.title, title)
      const updated = (await raw('catalog', {})).projects.find((g) => g.id === group.id)
      assert.deepEqual(
        updated.folders.map((f) => f.path),
        [target, project],
      )
      assert.equal((await api('reference')).data.length, 0)
      assert.equal(
        (await api('reference', undefined, target)).data.find((r) => r.name === 'server')?.path,
        project,
      )
      await click('prompt')
      await rpc('ui.type', { text: '@server' })
      await waitFor(() => pick('mention-reference:' + project), Boolean, 3000)
      await shot('mention')
      console.log(
        'PASS primary change, confirmation, cancellation, session move, reverse references and native @ picker',
      )
    } catch (error) {
      await shot('failure').catch(() => {})
      throw error
    }
  },
  { repositories: true, vertical: true, clean: true },
)
