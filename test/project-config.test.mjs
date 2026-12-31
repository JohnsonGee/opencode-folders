import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtemp,
  writeFile,
  readFile,
  mkdir,
  rm,
  symlink,
  link,
  readdir,
  unlink,
  utimes,
} from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'jsonc-parser'
import { readProject, saveProject } from '../src/project-config.mjs'

const testDir = fileURLToPath(new URL('.', import.meta.url))
async function fixture(t, content, name = 'opencode.jsonc') {
  const dir = await mkdtemp(path.join(testDir, '.config-test-'))
  t.after(async () => {
    assert.equal(path.dirname(dir), path.resolve(testDir))
    assert.match(path.basename(dir), /^\.config-test-/)
    await rm(dir, { recursive: true, force: true })
  })
  const root = path.join(dir, '应用 1')
  await mkdir(root)
  const file = path.join(root, name)
  if (content !== undefined) await writeFile(file, content)
  const row = (name = 'web', description = '', hidden = false) => ({
    name,
    path: path.join(dir, name),
    description,
    hidden,
  })
  return { root, dir, file, row, read: () => readFile(file, 'utf8') }
}

test('仅显式保存才创建配置，同盘使用相对路径，保存结果可重新加载', async (t) => {
  const { root, row, file, read } = await fixture(t)
  const baseline = await readProject(root)
  assert.equal(baseline.file, file)
  assert.deepEqual(baseline.entries, [])
  await saveProject(root, baseline.revision, [])
  assert.deepEqual(await readdir(root), [])
  const entries = [row('web', '前端页面'), row('资料', '说明', true)]
  const saved = await saveProject(root, baseline.revision, entries)
  assert.deepEqual(saved.entries, entries)
  assert.deepEqual(saved, await readProject(root))
  assert.deepEqual(JSON.parse(await read()), {
    references: {
      web: { path: '../web', description: '前端页面' },
      资料: { path: '../资料', description: '说明', hidden: true },
    },
  })
  const removed = await saveProject(root, saved.revision, [])
  assert.deepEqual(removed.entries, [])
  assert.deepEqual(JSON.parse(await read()), { references: {} })
  assert.deepEqual(await readdir(root), ['opencode.jsonc'])
})

test('只改目标字段，保留 BOM、换行、注释、Git 源及其他设置', async (t) => {
  const original = [
    '\uFEFF{',
    '\t// model comment',
    '\t"model":"keep",',
    '\t"references": {',
    '\t\t"old": "../retired",',
    '\t\t// protected comment',
    '\t\t"sdk": {"repository":"org/sdk","branch":"main"},',
    '\t\t"git": "org/repo",',
    '\t\t"docs": {"path":"../docs", /* path */ "description":"用途","hidden":true, "extra":2,},',
    '\t\t"web": "../web",',
    '\t\t"dynamic":{"path":"{env:DOCS_PATH}"},',
    '\t},',
    '\t"permission": "ask",',
    '}',
    '',
  ].join('\r\n')
  const { root, read, row } = await fixture(t, original)
  const current = await readProject(root)
  assert.deepEqual(current.reserved, ['sdk', 'git', 'dynamic'])
  assert.deepEqual(current.entries, [
    { ...row('old'), path: row('retired').path },
    row('docs', '用途', true),
    row(),
  ])
  await saveProject(root, current.revision, current.entries)
  assert.equal(await read(), original)
  const next = [{ ...row('docs', '产品需求', true), name: 'product' }, row('web', '前端'), row('sql')]
  const saved = await saveProject(root, current.revision, next)
  assert.deepEqual(new Set(saved.entries), new Set(next))
  const text = await read()
  assert.ok(text.startsWith('\uFEFF{\r\n'))
  assert.doesNotMatch(text, /(?<!\r)\n/)
  for (const part of [
    '// protected comment',
    '/* path */',
    '"extra":2',
    '"model":"keep"',
    '"git": "org/repo"',
    '"sdk": {"repository":"org/sdk","branch":"main"}',
    '"permission": "ask"',
    '"dynamic":{"path":"{env:DOCS_PATH}"}',
  ]) {
    assert.ok(text.includes(part), '缺失内容：' + part)
  }
  assert.equal(parse(text.slice(1)).references.product.description, '产品需求')
  await assert.rejects(saveProject(root, saved.revision, [row('sdk')]), /已被占用/)
  assert.equal(await read(), text)
})

test('只选优先级最高的配置，路径相对于实际配置文件，优先级发生变化拒绝旧版本写入', async (t) => {
  const original = '{"references":{"base":"../base"}}'
  const { root, read, row } = await fixture(t, original)
  const stale = await readProject(root)
  const sub = path.join(root, '.opencode')
  await mkdir(sub)
  const preferred = path.join(sub, 'opencode.jsonc')
  for (const dir of [sub, root]) await writeFile(path.join(dir, 'opencode.json'), '{}')
  await writeFile(preferred, '{"model":"untouched"}')
  await assert.rejects(saveProject(root, stale.revision, [row()]), /重新加载/)
  const current = await readProject(root)
  assert.equal(current.file, preferred)
  const saved = await saveProject(root, current.revision, [row()])
  assert.deepEqual(saved.entries, [row()])
  assert.equal(JSON.parse(await readFile(preferred, 'utf8')).references.web.path, '../../web')
  assert.equal(await read(), original)
})

test('严格 JSON 任意首、中、尾组合删除，清空说明及隐藏状态保持合法', async (t) => {
  const { root, row, read, file } = await fixture(t, undefined, 'opencode.json')
  const existing = JSON.stringify({
    references: { a: './a', b: { path: './b', hidden: true, description: 'text' }, c: './c' },
  })
  for (let mask = 0; mask < 8; mask++) {
    await writeFile(file, existing)
    const current = await readProject(root)
    const rows = current.entries
      .filter((r, i) => mask & (1 << i))
      .map((r) => ({ ...r, description: '', hidden: false }))
    if (mask % 2) rows.push(row('more'))
    const saved = await saveProject(root, current.revision, rows)
    assert.deepEqual(new Set(saved.entries), new Set(rows))
    assert.equal(Object.keys(JSON.parse(await read()).references).length, rows.length)
  }
})

test('拒绝错误 JSON、重复键、保留别名、配置变量、相对路径，原文件不被覆盖', async (t) => {
  const { root, row, file, read } = await fixture(t)
  for (const text of [
    '{"x":',
    '[]',
    '{"references":true}',
    '{"references":{"x":"./1","x":"./2"}}',
    '{"a":1,"a":2}',
  ]) {
    await writeFile(file, text)
    await assert.rejects(readProject(root))
    assert.equal(await read(), text)
  }
  await writeFile(file, '{}')
  const { revision } = await readProject(root)
  for (const rows of [
    [row('two words')],
    [row('__proto__')],
    [row('docs'), row('docs')],
    [row('x', '{file:private}')],
    [{ ...row(), path: './bad' }],
  ]) {
    await assert.rejects(saveProject(root, revision, rows))
    assert.equal(await read(), '{}')
  }
})

test('并发提交同个版本只接受一次，读取后发生外部修改时也拒绝覆盖', async (t) => {
  const { root, file, row, read } = await fixture(t, '{}')
  const { revision } = await readProject(root)
  const results = await Promise.allSettled(
    ['one', 'two'].map((name) => saveProject(root, revision, [row(name)])),
  )
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  const current = await readProject(root)
  const dirty = '{"model":"edited elsewhere"}'
  await writeFile(file, dirty)
  await assert.rejects(saveProject(root, current.revision, [row()]), /重新加载/)
  assert.equal(await read(), dirty)
  assert.deepEqual(await readdir(root), ['opencode.jsonc'])
})

test('拒绝目录联接与硬链接，防止项目修改外部配置', async (t) => {
  const { root, file, dir } = await fixture(t)
  const external = path.join(dir, 'opencode.jsonc')
  await writeFile(external, '{}')
  await link(external, file)
  await assert.rejects(readProject(root), /链接/)
  await unlink(file)
  await symlink(dir, path.join(root, '.opencode'), process.platform === 'win32' ? 'junction' : 'dir')
  await assert.rejects(readProject(root), /链接/)
  assert.equal(await readFile(external, 'utf8'), '{}')
})

test('拒绝活跃锁及未知锁内容，意外退出留下的过期空锁可恢复', async (t) => {
  const { root, file, row, read } = await fixture(t, '{}')
  const lock = file + '.opencode-folders.lock'
  const { revision } = await readProject(root)
  await mkdir(lock)
  await assert.rejects(saveProject(root, revision, [row()]), /正在保存/)
  const unknown = path.join(lock, 'user-file')
  await writeFile(unknown, 'keep')
  await utimes(lock, 1, 1)
  await assert.rejects(saveProject(root, revision, [row()]), /正在保存/)
  assert.equal(await readFile(unknown, 'utf8'), 'keep')
  assert.equal(await read(), '{}')
  await unlink(unknown)
  await utimes(lock, 1, 1)
  const saved = await saveProject(root, revision, [row()])
  assert.deepEqual(saved.entries, [row()])
  assert.deepEqual(await readdir(root), ['opencode.jsonc'])
})
