// Run with node test/projects.integration.mjs after building. Requires Git and a local OpenCode CLI.
// No desktop process, provider credentials, model requests or real repositories are used.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { ID, rowData } from '../src/contract.mjs'

const host26 = process.env.FOLDERS_TEST_26 === '1'
const cli = process.env.OPENCODE_TEST_CLI
  ? path.resolve(process.env.OPENCODE_TEST_CLI)
  : path.join(process.env.LOCALAPPDATA, 'Programs', '@opencode-aidesktop', 'opencode-cli.exe')
const repo = path.resolve(import.meta.dirname, '..')
const bundle = path.join(repo, host26 ? 'dist-rune26' : 'dist-rune', ID)
const base = await realpath(tmpdir())
const home = await mkdtemp(path.join(base, 'opencode-folders-it-'))
const at = (...parts) => path.join(home, ...parts)
const api = at('服务端')
const web = at('web ui')
const docs = at('参考资料')
const tools = at('工具')
const shared = at('shared')
const example = path.join(docs, 'sample.txt')
const dirs = {
  USERPROFILE: home,
  HOME: home,
  OPENCODE_TEST_HOME: home,
  LOCALAPPDATA: at('local'),
  APPDATA: at('roaming'),
  TEMP: at('tmp'),
  TMP: at('tmp'),
  TMPDIR: at('tmp'),
  XDG_CONFIG_HOME: at('config'),
  XDG_STATE_HOME: at('state'),
  XDG_DATA_HOME: at('data'),
  XDG_CACHE_HOME: at('cache'),
}
const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) =>
    /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|SYSTEMDRIVE|PROCESSOR_ARCHITECTURE|ProgramFiles|ProgramFiles\(x86\)|ProgramData|NUMBER_OF_PROCESSORS)$/i.test(
      key,
    ),
  ),
)
Object.assign(env, dirs, {
  OPENCODE_DB: at('data', 'opencode.db'),
  OPENCODE_DISABLE_AUTOUPDATE: '1',
  OPENCODE_DISABLE_MODELS_FETCH: '1',
  OPENCODE_DISABLE_CLAUDE_CODE: '1',
  OPENCODE_DISABLE_EXTERNAL_SKILLS: '1',
  OPENCODE_DISABLE_LSP_DOWNLOAD: '1',
  GIT_CONFIG_NOSYSTEM: '1',
  HTTP_PROXY: 'http://127.0.0.1:1',
  HTTPS_PROXY: 'http://127.0.0.1:1',
  NO_PROXY: 'localhost,127.0.0.1',
})

let service, endpoint, headers
const file = (dir) => path.join(dir, 'opencode.jsonc')
const row = (name, folder, description = '', hidden = false) => ({ name, path: folder, description, hidden })
const back = row('api', api, '服务端代码')
const front = row('web', web, '前端代码')
const ref = row('资料', docs, '项目资料', true)
const manual = row('manual', shared, '共享内容')
const other = row('tools', tools)
const config =
  '{\n  // Keep this comment and the original permission.\n  "permission":"ask",\n  "references":{"manual":{"path":"../shared","description":"共享内容"}}\n}\n'

async function prepare() {
  for (const folder of [...Object.values(dirs), api, web, tools, docs, shared])
    await mkdir(folder, { recursive: true })
  for (const cwd of [api, web])
    execFileSync('git', ['init', '--quiet'], { cwd, env, windowsHide: true, stdio: 'ignore' })
  const version = execFileSync(cli, ['--version'], {
    env,
    cwd: home,
    windowsHide: true,
    encoding: 'utf8',
  }).trim()
  assert.match(
    version,
    host26 ? /\bv?2\.6\.\d+\b/ : /\bv?2\.7\.\d+\b/,
    'Select the matching OpenCode CLI and build',
  )
  const installed = at('config', 'opencode', 'plugins', ID)
  if (process.env.FOLDERS_TEST_ROOT_PACKAGE === '1') {
    await mkdir(installed, { recursive: true })
    await cp(path.join(repo, 'package.json'), path.join(installed, 'package.json'))
    await cp(path.join(repo, 'plugin'), path.join(installed, 'plugin'), { recursive: true })
  } else await cp(bundle, installed, { recursive: true })
  await writeFile(example, 'test fixture')
  await writeFile(file(api), config)
  await writeFile(file(web), config)
  console.log('Testing', version)
}
async function start() {
  service = spawn(cli, ['serve', '--service', '--hostname', '127.0.0.1', '--port', '0'], {
    cwd: api,
    env,
    windowsHide: true,
    stdio: 'ignore',
  })
  let failed = false
  service.once('error', () => {
    failed = true
  })
  for (let n = 0; n < 200; n++) {
    if (failed || service.exitCode !== null) break
    const registration = await readFile(at('state', 'opencode', 'service.json'), 'utf8')
      .then(JSON.parse)
      .catch(() => null)
    if (registration?.pid === service.pid && registration.password) {
      const url = new URL(registration.url)
      assert.equal(url.protocol, 'http:')
      assert.equal(url.hostname, '127.0.0.1')
      endpoint = url.origin
      headers = {
        authorization: 'Basic ' + Buffer.from('opencode:' + registration.password).toString('base64'),
        'content-type': 'application/json',
      }
      if (
        await request('info').then(
          () => true,
          () => false,
        )
      )
        return
    }
    await delay(100)
  }
  throw Error('Isolated CLI service did not become ready')
}
async function stop() {
  if (service?.pid && service.exitCode === null && !service.signalCode) {
    const exited = once(service, 'exit')
    service.kill()
    await exited
  }
}
async function request(route, dir, body) {
  const url = new URL('/api/' + route, endpoint)
  if (dir) url.searchParams.set('location[directory]', dir)
  const result = await fetch(url, {
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
  })
  assert(result.ok, route + ' failed (HTTP ' + result.status + ')')
  return result.json()
}
async function ready(dir) {
  for (let i = 0; i < 60; i++) {
    const plugin = (await request('plugin', dir)).data.find((x) => x.id === ID)
    if (plugin?.state.status === 'active' && plugin.features.gui && plugin.features.server) return
    await delay(100)
  }
  throw Error('Plugin not active for test location')
}
async function rpc(dir, method, input = {}, ok = true) {
  const result = (await request('rpc/' + ID + '/' + method, dir, { input })).output
  assert.equal(result.ok, ok, method + ' ' + (result.error || 'unexpected result'))
  if (ok) assert(!result.warning, result.warning)
  else assert(result.error, method + ' should explain its rejection')
  return result
}
const state = async (dir) => (await rpc(dir, 'list')).state
const catalog = async (dir) => (await rpc(dir, 'catalog')).projects
const token = (group) => ({ id: group?.id ?? '', revision: group?.revision ?? '' })
const edit = (name, folders, group) => ({ ...token(group), name, folders })
const create = async (args) => (await request('session', null, args)).data
const session = async (id) => (await request('session/' + encodeURIComponent(id))).data

// Do not call the plugin's list RPC first. That could hide a stale registry in an already open location.
async function expectRefs(dir, expected) {
  const sort = (a, b) => a.name.localeCompare(b.name)
  const want = [...expected].sort(sort)
  let actual
  for (let i = 0; i < 20; i++) {
    actual = (await request('reference', dir)).data
      .map((r) => row(r.name, r.path, r.description, r.hidden))
      .sort(sort)
    if (JSON.stringify(actual) === JSON.stringify(want)) return
    await delay(60)
  }
  assert.deepEqual(actual, want)
}
async function run() {
  await prepare()
  await start()
  for (const dir of [api, web, tools]) await ready(dir)
  const before = await state(api)
  assert.equal(before.group, null)
  assert.equal(before.rootStatus, '')
  assert.deepEqual(before.local, { entries: [] })
  await expectRefs(api, [manual])
  await expectRefs(web, [manual])
  assert.deepEqual(await catalog(tools), [])
  const initial = edit('联调', [back, front, ref])
  await rpc(web, 'put', initial, false)
  const { group: first } = await rpc(api, 'put', initial)
  assert(first.id && first.revision)
  assert.deepEqual(first.folders, initial.folders)
  await expectRefs(api, [front, ref, manual])
  await stop()
  await start()
  for (const dir of [api, web, tools]) await ready(dir)
  await expectRefs(api, [front, ref, manual])
  const restored = await state(api)
  assert.deepEqual(restored.group, first)
  assert.deepEqual(restored.local.entries.map(rowData), [front, ref])
  const secondInput = edit('工具集', [other, back])
  await rpc(tools, 'put', { ...secondInput, name: first.name }, false)
  const { group: toolsProject } = await rpc(tools, 'put', secondInput)
  await expectRefs(tools, [back])
  assert.equal((await catalog(web)).length, 2)
  console.log('PASS project creation, restart, second project, native references and shared configuration')

  const title = '接口与页面'
  const renamed = edit(title, first.folders, first)
  await rpc(api, 'put', { ...renamed, folders: [back, front, { ...ref, name: 'WEB' }] }, false)
  await rpc(api, 'put', { ...renamed, folders: [back, front, { ...ref, path: web }] }, false)
  await rpc(api, 'put', { ...renamed, id: '', revision: '' }, false)
  await rpc(api, 'put', { ...renamed, revision: 'stale' }, false)
  // Two different Locations write the same catalog concurrently. Neither update may disappear.
  const renameOther = edit('工具与脚本', toolsProject.folders, toolsProject)
  const [{ group: updated }, { group: second }] = await Promise.all([
    rpc(api, 'put', renamed),
    rpc(tools, 'put', renameOther),
  ])
  const afterBoth = await catalog(web)
  assert.deepEqual(
    afterBoth.find((g) => g.id === updated.id),
    updated,
  )
  assert.deepEqual(
    afterBoth.find((g) => g.id === second.id),
    second,
  )
  assert.equal(updated.id, first.id)
  assert.equal(updated.name, title)
  assert.notEqual(updated.revision, first.revision)
  await rpc(api, 'put', renamed, false)
  assert.equal((await state(api)).group.revision, updated.revision)
  console.log('PASS rename, duplicate name, folder, alias and revision guards')

  const main = await create({ location: { directory: api }, title: 'Sample session' })
  const child = await create({ parentID: main.id, title: 'Sample child' })
  const peer = await create({ location: { directory: api }, title: 'Other session' })
  const swap = edit(title, [front, back, ref], updated)
  // A stale editor on A competes with making B primary. Only one writer can consume the revision.
  const stillHere = edit('旧窗口中的项目名', updated.folders, updated)
  const attempts = await Promise.all(
    [
      [web, swap],
      [api, stillHere],
    ].map(async ([dir, input]) => (await request('rpc/' + ID + '/put', dir, { input })).output),
  )
  assert.equal(attempts.filter((x) => x.ok).length, 1)
  assert(attempts.find((x) => !x.ok).error)
  const winner = attempts.find((x) => x.ok)
  assert(!winner.warning)
  const swapped = attempts[0].ok
    ? winner.group
    : (await rpc(web, 'put', edit(title, swap.folders, winner.group))).group
  assert.equal(swapped.id, first.id)
  assert.equal(swapped.name, title)
  assert.deepEqual(swapped.folders, swap.folders)
  await expectRefs(api, [manual])
  await expectRefs(web, [back, ref, manual])
  await expectRefs(tools, [back])
  assert.equal((await state(api)).group, null)
  assert.equal((await state(web)).group.id, first.id)
  assert.equal((await session(main.id)).location.directory, api)
  const move = { ...token(swapped), sessionID: main.id, from: api, to: web }
  await rpc(api, 'switchSession', { ...move, revision: updated.revision }, false)
  await rpc(api, 'switchSession', { ...move, to: tools }, false)
  await rpc(api, 'switchSession', { ...move, sessionID: child.id }, false)
  assert.equal((await session(main.id)).location.directory, api)
  const moved = await rpc(api, 'switchSession', move)
  assert.equal(moved.moved, true)
  assert.equal(moved.directory, web)
  const target = await session(main.id)
  assert.equal(target.location.directory, web)
  assert.notEqual(target.projectID, main.projectID)
  assert.equal((await session(child.id)).location.directory, web)
  assert.equal((await session(peer.id)).location.directory, api)
  await rpc(api, 'switchSession', move, false)
  console.log('PASS live swap without reloading, optional session move across Git repositories')

  await stop()
  await start()
  for (const dir of [api, web, tools]) await ready(dir)
  await expectRefs(api, [manual])
  await expectRefs(web, [manual, back, ref])
  await expectRefs(tools, [back])
  assert.equal((await session(main.id)).location.directory, web)
  assert.deepEqual(
    (await catalog(api)).find((g) => g.id === first.id),
    swapped,
  )
  await rpc(web, 'forget', token(updated), false)
  const { projects } = await rpc(web, 'forget', token(swapped))
  assert.deepEqual(projects, [second])
  await expectRefs(web, [manual])
  await expectRefs(api, [manual])
  await expectRefs(tools, [back])
  await rpc(web, 'forget', token(swapped), false)
  assert.deepEqual((await state(api)).local, { entries: [] })
  const { group: rebuilt } = await rpc(api, 'put', edit(title, [back, front]))
  assert.notEqual(rebuilt.id, first.id)
  await expectRefs(api, [front, manual])
  await rpc(api, 'forget', token(rebuilt))
  await expectRefs(api, [manual])
  assert.equal((await state(web)).group, null)
  assert.equal((await session(main.id)).location.directory, web)
  for (const dir of [api, web]) assert.equal(await readFile(file(dir), 'utf8'), config)
  assert.equal(await readFile(example, 'utf8'), 'test fixture')
  console.log('PASS restart, forget, recreate, unmodified JSONC, files and sessions')
}
try {
  await run()
} finally {
  await stop()
  if (
    path.dirname(home) === base &&
    path.basename(home).startsWith('opencode-folders-it-') &&
    (await realpath(home)) === home
  ) {
    await rm(home, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 })
  }
}
