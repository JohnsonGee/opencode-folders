// Acceptance on an isolated OpenCode 2.6 / 2.7 service. No prompts or model calls.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { mkdir, mkdtemp, readFile, cp, writeFile, readdir, realpath, rm } from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { ID } from '../src/contract.mjs'

const cli =
  process.env.OPENCODE_TEST_CLI ||
  path.join(process.env.LOCALAPPDATA, 'Programs', '@opencode-aidesktop', 'opencode-cli.exe')
const base = fileURLToPath(new URL('../', import.meta.url))
const temp = await realpath(tmpdir())
const home = await mkdtemp(path.join(temp, 'opencode-folders-host-'))
const p = (...parts) => path.join(home, ...parts)
const project = p('主工程'),
  other = p('其他工程'),
  web = p('web ui'),
  docs = p('参考文档')
const dirs = {
  HOME: home,
  USERPROFILE: home,
  APPDATA: p('roaming'),
  LOCALAPPDATA: p('local'),
  TEMP: p('temp'),
  TMP: p('temp'),
  OPENCODE_TEST_HOME: home,
  XDG_CONFIG_HOME: p('config'),
  XDG_DATA_HOME: p('data'),
  XDG_CACHE_HOME: p('cache'),
  XDG_STATE_HOME: p('state'),
}
const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) =>
    /^(PATH|PATHEXT|SystemRoot|WINDIR|COMSPEC|SYSTEMDRIVE|PROCESSOR_ARCHITECTURE|ProgramFiles|ProgramFiles\(x86\)|ProgramData|NUMBER_OF_PROCESSORS)$/i.test(
      k,
    ),
  ),
)
Object.assign(env, dirs, {
  OPENCODE_DB: p('data', 'opencode.db'),
  OPENCODE_DISABLE_AUTOUPDATE: '1',
  OPENCODE_DISABLE_MODELS_FETCH: '1',
  OPENCODE_DISABLE_CLAUDE_CODE: '1',
  OPENCODE_DISABLE_EXTERNAL_SKILLS: '1',
  OPENCODE_DISABLE_LSP_DOWNLOAD: '1',
})
for (const d of [...Object.values(dirs), project, other, web, docs]) await mkdir(d, { recursive: true })
const buildDir = process.env.FOLDERS_TEST_26 === '1' ? 'dist-rune26' : 'dist-rune'
const installed = p('config', 'opencode', 'plugins', ID)
if (process.env.FOLDERS_TEST_ROOT_PACKAGE === '1') {
  await mkdir(installed, { recursive: true })
  await cp(path.join(base, 'package.json'), path.join(installed, 'package.json'))
  await cp(path.join(base, 'plugin'), path.join(installed, 'plugin'), { recursive: true })
} else await cp(path.join(base, buildDir, ID), installed, { recursive: true })
await writeFile(path.join(web, 'example.txt'), 'fixture')
const config = path.join(project, 'opencode.jsonc')
await writeFile(config, '{\n  // 不要修改\n  "permission": "ask",\n}\n')
let service,
  url,
  auth,
  log = ''
async function start() {
  service = spawn(cli, ['serve', '--service', '--hostname', '127.0.0.1', '--port', '0'], {
    cwd: project,
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  for (const pipe of [service.stdout, service.stderr]) pipe.on('data', (s) => (log += s))
  for (let n = 0; n < 200; n++) {
    if (service.exitCode !== null) break
    for (const f of [
      p('state', 'opencode', 'service.json'),
      p('.local', 'state', 'opencode', 'service.json'),
    ]) {
      try {
        const status = JSON.parse(await readFile(f, 'utf8'))
        if (status.pid && status.pid !== service.pid) continue
        url = status.url
        if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw Error('unexpected hostname')
        auth = status.password
          ? {
              authorization:
                'Basic ' +
                Buffer.from((status.username || 'opencode') + ':' + status.password).toString('base64'),
            }
          : {}
        if ((await fetch(url + '/api/info', { headers: auth })).ok) return
      } catch {}
    }
    await delay(100)
  }
  throw Error(
    'Isolated service failed. ' +
      JSON.stringify((await readdir(home, { recursive: true })).filter((x) => x.endsWith('service.json'))),
  )
}
async function stop() {
  if (service && service.exitCode === null && !service.signalCode) {
    const exited = once(service, 'exit')
    service.kill()
    await exited
  }
}
async function request(route, dir = project, input) {
  const endpoint = new URL('/api/' + route, url)
  if (dir) endpoint.searchParams.set('location[directory]', dir)
  const res = await fetch(endpoint, {
    headers: { ...auth, 'content-type': 'application/json' },
    ...(input ? { method: 'POST', body: JSON.stringify({ input }) } : {}),
    signal: AbortSignal.timeout(18000),
  })
  const data = await res.json()
  if (!res.ok) throw Error(route + ' ' + res.status + ' ' + JSON.stringify(data).slice(0, 600))
  return data
}
const ready = async (dir) => {
  let found
  for (let n = 0; n < 40; n++) {
    const all = (await request('plugin', dir)).data
    found = all.find((x) => x.id === ID)
    if (found?.state.status === 'active') return found
    await delay(90)
  }
  throw Error('No plugin: ' + JSON.stringify(found))
}
const call = async (method, input = {}, dir = project) =>
  (await request('rpc/' + ID + '/' + method, dir, input)).output
const list = async (dir) => {
  await ready(dir)
  const res = await call('list', {}, dir)
  assert(res.ok, JSON.stringify(res))
  return res.state
}
const references = async (dir) => (await request('reference', dir)).data.map((r) => r.name).sort()
const entry = (name, path) => ({ name, path, description: '用途 ' + name, hidden: false })
const put = async (state, entries) => {
  const result = await call(
    'put',
    {
      id: state.group?.id ?? '',
      revision: state.group?.revision ?? '',
      name: 'Sample project',
      folders: [entry('main', state.root), ...entries],
    },
    state.root,
  )
  assert(result.ok, result.error)
  assert(!result.warning, result.warning)
  const saved = await list(state.root)
  assert.deepEqual(saved.group, result.group)
  return saved
}
const saveShared = async (state, entries) => {
  const result = await call(
    'save',
    { root: state.root, scope: 'project', revision: state.project.revision, entries },
    state.root,
  )
  assert(result.ok, JSON.stringify(result))
  assert(!result.warning, result.warning)
  return result.state
}
try {
  await start()
  const plugin = await ready(null)
  console.log('Plugin', plugin?.state, plugin?.features)
  assert.equal(plugin?.state.status, 'active')
  assert(plugin.features.gui)
  const loadedGui = (await request('plugin/gui?id=' + ID, null)).data
  const relativeManifest = path.relative(installed, loadedGui.manifest).split(path.sep).join('/')
  const expectedManifest =
    process.env.FOLDERS_TEST_ROOT_PACKAGE === '1' ? 'plugin/gui/plugin.toml' : 'gui/plugin.toml'
  assert.equal(relativeManifest, expectedManifest)
  console.log('GUI', relativeManifest, 'version', (await request('info', null)).version)
  const script = await readFile(path.join(path.dirname(loadedGui.manifest), 'init.js'), 'utf8')
  assert(script.includes('session.location.menu'))
  let current = await list()
  assert.equal(current.root, project)
  const original = await readFile(config, 'utf8')
  current = await put(current, [entry('web', web), entry('资料', docs)])
  assert.deepEqual(await references(), ['web', '资料'])
  assert.equal(await readFile(config, 'utf8'), original)
  assert.equal((await list(other)).local.entries.length, 0)
  assert.deepEqual(await references(other), [])
  assert.equal(
    (
      await call('put', {
        id: current.group.id,
        revision: 'outdated',
        name: 'Sample project',
        folders: [entry('main', project)],
      })
    ).ok,
    false,
  )
  console.log('PASS project multi-add, native registry, second location and stale write')
  await stop()
  await start()
  await ready(project)
  assert.deepEqual(await references(), ['web', '资料'])
  current = await list()
  current = await put(current, [entry('ui', web)])
  assert.deepEqual(await references(), ['ui'])
  console.log('PASS restart, rename and remove')
  const originalRevision = current.project.revision
  current = await saveShared(current, [entry('docs', docs)])
  assert.equal(
    (await call('save', { scope: 'project', root: project, revision: originalRevision, entries: [] })).ok,
    false,
  )
  assert.deepEqual(await references(), ['docs', 'ui'])
  assert.match(await readFile(config, 'utf8'), /不要修改/)
  assert(!(await readFile(config, 'utf8')).includes('web ui'))
  current = await saveShared(current, [])
  current = await put(current, [])
  assert.equal(current.group.folders.length, 1)
  assert.deepEqual(await references(), [])
  assert.equal(await readFile(path.join(web, 'example.txt'), 'utf8'), 'fixture')
  console.log(
    'PASS project JSONC refresh, keep local paths private, remove references without deleting files',
  )
} catch (e) {
  console.error(log.slice(-1200).replace(/password[^ ]*/gi, '***'))
  throw e
} finally {
  await stop()
  if (
    path.dirname(home) === temp &&
    path.basename(home).startsWith('opencode-folders-host-') &&
    (await realpath(home)) === home
  )
    await rm(home, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 })
}
