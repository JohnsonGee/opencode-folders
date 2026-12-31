// Official Rune Drive simulation harness. Requires Windows OpenCode Desktop 2.6.0 or 2.7.0 and Node 22+.
// The UI is rendered offscreen by the actual installed app. No user windows, files, or profiles used.
import { readFile, writeFile, mkdir, mkdtemp, cp, realpath, lstat, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
const host = import.meta.dirname
const v26 = process.argv.includes('--v26')
const binaries =
  process.env.RUNE_TEST_BIN || path.join(process.env.LOCALAPPDATA, 'Programs', '@opencode-aidesktop')
const cli = path.join(binaries, 'opencode-cli.exe')
const gui = path.join(binaries, 'opencode-desktop.exe')
const ID = 'opencode-folders'
// RUNE_BUILD_ROOT is the directory containing dist-rune/ and dist-rune26/.
const buildRoot = process.env.RUNE_BUILD_ROOT || path.resolve(host, '..', '..')
const distribution = path.resolve(buildRoot, v26 ? 'dist-rune26' : 'dist-rune', ID)
const has = (flag) => process.argv.includes(flag)
const allowed =
  /^(path|pathext|os|systemroot|windir|systemdrive|number_of_processors|processor_architecture|programfiles|programfiles\(x86\)|programw6432|commonprogramfiles|comspec)$/i
const whiteList = Object.fromEntries(Object.entries(process.env).filter(([k]) => allowed.test(k)))
async function vacantPort() {
  const s = createServer()
  s.listen(0, '127.0.0.1')
  await once(s, 'listening')
  const { port } = s.address()
  await new Promise((resolve) => s.close(resolve))
  return port
}
async function waitFor(action, check, ms = 10000) {
  let previous
  for (let start = Date.now(); Date.now() - start < ms; ) {
    try {
      const result = await action()
      if (check(result)) return result
    } catch (e) {
      previous = e
    }
    await delay(125)
  }
  throw previous ?? Error('Timed out waiting for Rune Drive')
}
async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  const done = once(child, 'exit')
  child.kill()
  await Promise.race([done, delay(2000, null, { ref: false })])
}
// Never clean old test runs or follow links. Only this run's exact cache folders
// are removed, never the project fixture, screenshots or diagnostics.
async function cleanFixture(dir) {
  const resolved = await realpath(dir)
  assert.equal(resolved, dir)
  assert.equal(path.dirname(resolved), await realpath(host))
  assert.match(path.basename(dir), /^run-[A-Za-z0-9]{6}$/)
  for (const name of ['tmp', 'cache', 'AppData', 'rune', 'config', 'drive', 'state', 'data']) {
    const target = path.join(resolved, name)
    if (!existsSync(target)) continue
    assert.equal(await realpath(target), target)
    assert.equal(path.dirname(target), resolved)
    const info = await lstat(target)
    assert(info.isDirectory() && !info.isSymbolicLink())
    await rm(target, { recursive: true, maxRetries: 3, retryDelay: 200 })
  }
}
export async function run(test, { vertical = false, clean = false, repositories = false } = {}) {
  assert.equal(process.platform, 'win32')
  assert.equal(
    (await readFile(path.join(binaries, 'opencode-cli.version'), 'utf8')).trim(),
    v26 ? '2.6.0' : '2.7.0',
  )
  let dll = await readFile(path.join(binaries, 'opencode-desktop.dll'))
  for (const marker of [
    'OPENCODE_DRIVE',
    'rune-drive: serving',
    'RUNE_DIRS_ROOT',
    '--plugin-index',
    '--plugin-dir',
  ])
    assert(dll.includes(marker), 'Missing required simulation feature ' + marker)
  dll = null
  const dir = await mkdtemp(path.join(host, 'run-'))
  const p = (...parts) => path.join(dir, ...parts)
  console.log('Run:', dir)
  const project = p('sample-project'),
    folders = [p('frontend'), p('产品 文档')],
    config = p('config', 'opencode')
  const socketURL = 'ws://127.0.0.1:' + (await vacantPort())
  const files = {
    USERPROFILE: dir,
    HOME: dir,
    APPDATA: p('AppData', 'Roaming'),
    LOCALAPPDATA: p('AppData', 'Local'),
    XDG_CONFIG_HOME: p('config'),
    XDG_STATE_HOME: p('state'),
    XDG_DATA_HOME: p('data'),
    XDG_CACHE_HOME: p('cache'),
    TEMP: p('tmp'),
    TMP: p('tmp'),
    TMPDIR: p('tmp'),
    RUNE_DIRS_ROOT: p('rune'),
    OPENCODE_TEST_HOME: dir,
    OPENCODE_CONFIG_DIR: config,
    DRIVE_REGISTRY_DIR: p('drive'),
  }
  for (const folder of [...Object.values(files), project, ...folders])
    await mkdir(folder, { recursive: true })
  for (const folder of folders)
    await writeFile(path.join(folder, 'README.md'), 'Temporary Rune test fixture.')
  await writeFile(
    p('drive', 'folders.json'),
    JSON.stringify({
      endpoints: { ui: socketURL },
      viewport: { cols: 1280, rows: 830 },
      display: { theme: has('--dark') ? 'dark' : 'light', scale: 1 },
    }),
  )
  await writeFile(
    path.join(config, 'opencode.jsonc'),
    JSON.stringify({ permission: 'ask', plugins: ['-opencode.config.compatibility'] }),
  )
  const env = {
    ...whiteList,
    ...files,
    LANG: 'zh_CN.UTF-8',
    LC_ALL: 'zh_CN.UTF-8',
    USERNAME: 'RuneFixture',
    OPENCODE_CLIENT: 'desktop',
    OPENCODE_DISABLE_AUTOUPDATE: 'true',
    OPENCODE_DISABLE_MODELS_FETCH: 'true',
    OPENCODE_DISABLE_EXTERNAL_SKILLS: 'true',
    OPENCODE_DISABLE_CLAUDE_CODE: 'true',
    OPENCODE_DISABLE_LSP_DOWNLOAD: 'true',
    OPENCODE_DB: p('data', 'test.db'),
    OPENCODE_DISABLE_EMBEDDED_WEB_UI: 'true',
    HTTP_PROXY: 'http://127.0.0.1:1',
    HTTPS_PROXY: 'http://127.0.0.1:1',
    ALL_PROXY: 'http://127.0.0.1:1',
    NO_PROXY: 'localhost,127.0.0.1,::1',
  }
  const plugin = path.join(config, 'plugins', ID)
  // Without an explicit Git boundary, running from a clone makes both folders
  // inherit the parent repository ID. Exercise genuinely independent projects.
  if (repositories) {
    for (const folder of [project, ...folders]) {
      execFileSync('git', ['init', '--quiet', '--initial-branch=main'], {
        cwd: folder,
        env,
        windowsHide: true,
      })
    }
  }
  let manifest
  if (!has('--host')) {
    const pkg = JSON.parse(await readFile(path.join(distribution, 'package.json'), 'utf8'))
    assert.equal(pkg.name, ID)
    manifest = path.resolve(plugin, pkg.exports['./gui-experimental'])
    assert.ok(manifest.startsWith(plugin + path.sep) && path.basename(manifest) === 'plugin.toml')
    await cp(distribution, plugin, { recursive: true })
    assert.ok(existsSync(manifest))
  }
  let backend,
    app,
    ws,
    output = '',
    secrets = []
  const scrub = (s) => secrets.reduce((prev, secret) => prev.replaceAll(secret, '[hidden]'), String(s))
  const teardown = async () => {
    ws?.close()
    await stop(app)
    await stop(backend)
  }
  for (const name of ['SIGINT', 'SIGTERM'])
    process.once(name, async () => {
      await teardown()
      process.exit(130)
    })
  const launch = (exe, args, environment) => {
    const child = spawn(exe, args, {
      env: environment,
      cwd: project,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (chunk) => {
        output += chunk.toString()
      })
    return child
  }
  try {
    backend = launch(cli, ['serve', '--service', '--hostname', '127.0.0.1', '--port', '0'], env)
    const service = await waitFor(
      async () => JSON.parse(await readFile(p('state', 'opencode', 'service.json'), 'utf8')),
      (s) => s.pid === backend.pid,
    )
    assert.equal(new URL(service.url).hostname, '127.0.0.1')
    assert.equal(new URL(service.url).protocol, 'http:')
    assert(service.password)
    const token = Buffer.from('opencode:' + service.password).toString('base64')
    secrets = [service.password, token]
    const api = async (route, body, directory = project) => {
      assert(path.resolve(directory).startsWith(dir + path.sep), 'Unexpected test folder')
      const u = new URL('/api/' + route, service.url)
      assert.equal(u.origin, new URL(service.url).origin)
      u.searchParams.set('location[directory]', directory)
      const r = await fetch(u, {
        headers: { Authorization: 'Basic ' + token, 'Content-Type': 'application/json' },
        ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(6500),
      })
      const value = await r.json()
      if (!r.ok) throw Error(route + ' ' + r.status + ' ' + scrub(JSON.stringify(value)).slice(0, 500))
      return value
    }
    await waitFor(() => api('info'), Boolean)
    if (manifest) {
      const info = await waitFor(
        async () => (await api('plugin')).data.find((x) => x.id === ID),
        (x) => !!x,
      )
      console.log('CLI plugin', info.state, info.features)
      assert.equal(info.state.status, 'active')
    }
    const args = ['--server', service.url, '--directory', project, '--plugin-index', '--reduced-motion']
    if (has('--english')) args.push('--language', 'en')
    if (vertical) args.push('--tab-layout', 'vertical')
    if (manifest && !has('--trust')) args.push('--plugin-dir', path.dirname(manifest))
    const startDesktop = async () => {
      app = launch(gui, args, {
        ...env,
        OPENCODE_DRIVE: 'folders',
        OPENCODE_SERVER_URL: service.url,
        OPENCODE_SERVER_PASSWORD: service.password,
        OPENCODE_SERVER_USERNAME: 'opencode',
      })
      ws = await waitFor(
        async () => {
          if (app.exitCode !== null) throw Error('Drive host exited ' + app.exitCode)
          const s = new WebSocket(socketURL)
          return await new Promise((ok, fail) => {
            s.onopen = () => ok(s)
            s.onerror = () => fail(Error('Drive socket unavailable'))
          })
        },
        Boolean,
        12000,
      )
    }
    await startDesktop()
    let seq = 1
    const rpc = async (method, params = {}) => {
      const id = seq++
      return await new Promise((ok, fail) => {
        const timer = setTimeout(() => fail(Error('Drive timed out ' + method)), 10000)
        ws.onmessage = (e) => {
          const body = JSON.parse(e.data)
          if (body.id !== id) return
          clearTimeout(timer)
          if (body.error) fail(Error(body.error.message))
          else ok(body.result)
        }
        ws.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }))
      })
    }
    const handshakeDrive = async () => {
      const handshake = await rpc('simulation.handshake', {
        client: { name: 'OpenCodeFolders', version: '1.0' },
        offeredVersions: [1],
        expectedRole: 'ui',
        requiredCapabilities: ['ui.snapshot', 'ui.captureImage'],
      })
      assert.equal(handshake.server.name, 'opencode-rune')
      assert.equal(handshake.server.version, v26 ? '2.6.0' : '2.7.0')
      console.log('Official Drive endpoint', handshake.server)
    }
    await handshakeDrive()
    const restart = async () => {
      await delay(1100)
      ws.close()
      await stop(app)
      await startDesktop()
      await handshakeDrive()
      await delay(1250)
    }
    const shot = async (name) => {
      await delay(210)
      const snap = await rpc('ui.snapshot')
      await writeFile(p(name + '.json'), JSON.stringify(snap.nodes, null, 2))
      if (!has('--fast')) {
        try {
          const result = await rpc('ui.captureImage')
          assert.equal(result.format, 'png')
          await writeFile(p(name + '.png'), Buffer.from(result.data, 'base64'))
        } catch (e) {
          console.log('Capture unavailable:', e.message)
        }
      }
      console.log(
        name,
        snap.nodes
          .map((n) => n.label)
          .filter(Boolean)
          .slice(-55)
          .join(' | ')
          .slice(-1250),
      )
      return snap.nodes
    }
    await delay(1200)
    console.log(
      'Plugin logs:',
      scrub(output)
        .split('\n')
        .filter((s) => s.includes(ID) || s.includes('plugin index: error:'))
        .join('\n')
        .slice(-1800),
    )
    await test({ p, project, folders, api, rpc, shot, waitFor, restart })
    assert(!output.includes('plugin ' + ID + ': Error:'), 'GUI plugin reported an error')
  } catch (e) {
    console.log('Host diagnostics:', scrub(output).slice(-1800))
    throw e
  } finally {
    await teardown()
    await writeFile(p('diagnostics.log'), scrub(output))
    if (clean) await cleanFixture(dir)
  }
}
