import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm, symlink, readFile, rename } from 'node:fs/promises'
import path from 'node:path'
import { createManager } from '../src/service.mjs'
import { incoming, errors } from '../src/rows.mjs'
import { aliasError, rowData, rpc } from '../src/contract.mjs'

async function setup(t) {
  const dir = await mkdtemp(path.join(import.meta.dirname, '.folders-test-'))
  t.after(async () => {
    assert.equal(path.dirname(dir), import.meta.dirname)
    assert.match(path.basename(dir), /^\.folders-test-/)
    await rm(dir, { recursive: true, force: true })
  })
  const [root, web, docs, other] = ['主项目', 'WEB', '参考 资料', '其他项目'].map((name) =>
    path.join(dir, name),
  )
  await Promise.all([root, web, docs, other].map((d) => mkdir(d)))
  const data = new Map()
  const storage = { get: async (key) => data.get(key), set: async (key, value) => data.set(key, value) }
  const inherited = new Map()
  const open = async (directory = root) => {
    let hook, current
    const reload = async () => {
      current = new Map(inherited)
      hook({ get: (k) => current.get(k), add: (k, v) => current.set(k, v) })
    }
    const reference = {
      transform: async (fn) => {
        hook = fn
        await reload()
      },
      reload,
      list: async () => ({ data: [...current].map(([name, source]) => ({ name, source, ...source })) }),
    }
    const api = await createManager({ location: { directory }, reference, storage })
    t.after(api.dispose)
    const state = async () => (await api.list()).state
    const save = async (entries, before) => {
      const group = (before ?? (await state())).group
      return api.put({
        id: group?.id ?? '',
        name: '本地项目',
        revision: group?.revision ?? '',
        folders: [row('primary', directory), ...entries],
      })
    }
    return { state, save, reference, api }
  }
  return { dir, root, web, docs, other, open, inherited, storage, data, ...(await open()) }
}
const row = (name, path, description = '') => ({ name, path, description, hidden: false })
test('选择器忽略重复目录、项目自身，中文和重名文件夹可生成不同别名', async (t) => {
  const { state, root, web, docs, other } = await setup(t)
  const snapshot = await state()
  const next = incoming([root, web, web.toLowerCase(), docs, path.join(other, 'web')], snapshot, 'local', [])
  assert.deepEqual(
    next.map((r) => r.name),
    ['WEB', '参考-资料', 'web-2'],
  )
  assert.deepEqual(errors(snapshot, 'local', next), ['', '', ''])
  assert.match(errors(snapshot, 'local', [...next, row('WEB', other)]).at(-1), /别名/)
  for (const name of ['', 'a b', 'a/b', 'docs,api', '\\', '__proto__', '@test', '{env:key}'])
    assert(aliasError(name))
})

test('目录、链接、路径类型、别名与外来项目校验失败时整批不写入', async (t) => {
  const { api, save, state, root, web, docs, other } = await setup(t)
  const link = path.join(other, 'alias')
  await symlink(web, link, process.platform === 'win32' ? 'junction' : 'dir')
  const file = path.join(other, 'test.txt')
  await writeFile(file, 'test')
  for (const invalid of [
    row('bad name', docs),
    row('web', docs),
    row('main', root),
    row('n', link),
    row('n', path.join(web, 'missing')),
    row('n', file),
    row('n', '../x'),
  ])
    await assert.rejects(save([row('web', web), invalid]))
  await assert.rejects(
    api.put({ id: '', revision: '', name: '其他项目', folders: [row('other', other)] }),
    /项目位置/,
  )
  await assert.rejects(
    api.save({
      root: other,
      scope: 'project',
      revision: (await state()).project.revision,
      entries: [row('web', web)],
    }),
    /项目位置/,
  )
  assert.equal((await state()).local.entries.length, 0)
})

test('并发窗口只接受一个版本，本机清单按位置隔离，重开恢复并保留原始说明', async (t) => {
  const { open, save, state, web, other, data } = await setup(t)
  const input = { ...row('web', web, '  用途  '), hidden: true }
  await save([])
  const before = await state()
  const result = await Promise.allSettled([save([input], before), save([input], before)])
  assert.equal(result.filter((r) => r.status === 'rejected').length, 1)
  assert.deepEqual([...data.keys()], ['projects'])
  assert.deepEqual(data.get('projects'), { items: [(await state()).group] })
  assert.equal((await (await open(other)).state()).local.entries.length, 0)
  assert.deepEqual((await (await open()).state()).local.entries.map(rowData), [input])
})
test('保留已有全局引用，读写本机清单不触碰损坏的项目配置', async (t) => {
  const { open, root, inherited, web, docs } = await setup(t)
  const file = path.join(root, 'opencode.jsonc')
  await writeFile(file, '{broken')
  inherited.set('docs', { type: 'local', path: docs })
  const { state, save } = await open()
  assert.match((await state()).project.error, /格式/)
  await assert.rejects(save([row('docs', web)]), /占用/)
  await assert.rejects(save([row('web', docs)]), /添加/)
  await save([row('web', web)])
  assert.equal(await readFile(file, 'utf8'), '{broken')
  assert.equal((await state()).inherited[0].name, 'docs')
})
test('目录失效仍可移除，刷新失败与写入失败分别报告', async (t) => {
  const { dir, save, state, reference, web, docs, storage } = await setup(t)
  await save([row('web', web), row('docs', docs)])
  await rename(web, path.join(dir, 'moved'))
  assert.match((await state()).local.entries[0].status, /不存在/)
  await save([row('docs', docs)])
  const recover = reference.reload
  reference.reload = async () => {
    throw Error('reload error')
  }
  const res = await save([])
  assert.match(res.warning, /已保存/)
  reference.reload = recover
  assert.deepEqual((await state()).inherited, [])
  storage.set = async () => {
    throw Error('storage unavailable')
  }
  await assert.rejects(save([row('docs', docs)]), /storage unavailable/)
  assert.deepEqual((await state()).local.entries, [])
})
test('项目共享接口独立校验配置版本，不能覆盖本地项目', async (t) => {
  const { api, save, state, root, web, data } = await setup(t)
  const created = await save([row('web', web)])
  assert.deepEqual(rpc.methods.save.input.properties.scope.enum, ['project'])
  assert.deepEqual(rpc.methods.put.input.required, ['id', 'revision', 'name', 'folders'])
  const snapshot = await state()
  assert.deepEqual(Object.keys(snapshot.local), ['entries'])
  await assert.rejects(api.save({ root, revision: snapshot.project.revision, entries: [] }), /项目位置/)
  await assert.rejects(api.save({ root, scope: 'project', revision: 'stale', entries: [] }), /变化/)
  assert.deepEqual(data.get('projects'), { items: [created.group] })
})
test('损坏的项目清单被拒绝且不改写', async (t) => {
  const { open, data } = await setup(t)
  const invalid = { items: [{ name: '错误清单', folders: [] }] }
  data.set('projects', invalid)
  await assert.rejects(open(), /格式有误/)
  assert.deepEqual(data.get('projects'), invalid)
})

test('共享引用导入项目后在两个视图均可见，修改其他配置时不会被误判为重复', async (t) => {
  const { root, web, open, inherited } = await setup(t)
  const ref = row('web', web, 'Frontend')
  const file = path.join(root, 'opencode.jsonc')
  await writeFile(file, JSON.stringify({ references: { web: { path: web, description: ref.description } } }))
  inherited.set('web', { type: 'local', path: web, description: ref.description })
  const { save, state, api } = await open()
  await save([ref])
  const snapshot = await state()
  assert.equal(snapshot.local.entries[0].active, true)
  assert.equal(snapshot.project.entries[0].active, true)
  assert.deepEqual(errors(snapshot, 'project', [ref]), [''])
  const res = await api.save({ root, scope: 'project', revision: snapshot.project.revision, entries: [ref] })
  assert.equal(res.warning, '')
  assert.equal(res.state.local.entries.length, 1)
})
