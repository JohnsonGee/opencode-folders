import path from 'node:path'
import { realpath } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { ID, aliasError, rowData } from './contract.mjs'
import { keyOf, digest, inspect, sameSource, validate } from './folders.mjs'
import { moveCurrent } from './move.mjs'

// One plugin KV value is the commit point. Item IDs survive renames, path changes and reordering.
// A project has a nonempty ordered list. Only its first folder supplies the active Location.
const key = 'projects'
// The sidecar instantiates the module separately for each Location. They share one
// process and one plugin KV namespace. Share only the queue and active callbacks,
// never a cached catalog or server credentials. Cleanup detaches each closed Location.
const slot = Symbol.for(ID + '/location-coordinator')
const coordinator = (globalThis[slot] ??= { views: new Set(), tail: Promise.resolve() })
const { views } = coordinator
const stale = () => new Error('项目已在其他窗口更改，请刷新后重试。')
const same = (a, b) => keyOf(a) === keyOf(b)
export function exclusive(ctx, fn) {
  if (ctx.location.workspaceID != null) return Promise.reject(Error('远程工作区不能修改本地项目。'))
  const next = coordinator.tail.then(fn)
  coordinator.tail = next.then(
    () => {},
    () => {},
  )
  return next
}
export function observe(ctx, root, sync) {
  if (ctx.location.workspaceID != null) return () => {}
  const view = { root, sync, read: async () => (await ctx.reference.list()).data }
  views.add(view)
  return () => views.delete(view)
}
export async function readBook(ctx) {
  if (ctx.location.workspaceID != null) return { items: [] }
  const data = await ctx.storage.get(key)
  if (data == null) return { items: [] }
  if (
    !Array.isArray(data.items) ||
    data.items.some(
      (g) =>
        ![g?.id, g?.revision, g?.name].every((value) => typeof value === 'string' && value.trim()) ||
        !Array.isArray(g.folders) ||
        !g.folders.length ||
        g.folders.some(
          (r) =>
            typeof r?.name !== 'string' ||
            !r.name ||
            typeof r.path !== 'string' ||
            !path.isAbsolute(r.path) ||
            typeof r.description !== 'string' ||
            typeof r.hidden !== 'boolean',
        ),
    )
  ) {
    throw Error('本地项目清单格式有误，已停止写入并保留原数据。')
  }
  return data
}
export function lookup(book, root) {
  return book.items.find((item) => same(item.folders[0].path, root))
}
export function projectInfo(item) {
  return { id: item.id, name: item.name, folders: item.folders.map(rowData), revision: item.revision }
}
const catalog = (book) => ({ projects: book.items.map(projectInfo) })
function existing(book, req) {
  const g = book.items.find((p) => p.id === req.id)
  if (!g || g.revision !== req.revision) throw stale()
  return g
}
function checkScope(ctx) {
  if (ctx.location.workspaceID != null) throw Error('请连接本机的 OpenCode 服务。')
}
async function publish(ctx, before, next, roots) {
  if (digest(await readBook(ctx)) !== digest(before)) throw stale()
  await ctx.storage.set(key, next)
  // A persisted write must not be presented as a failed transaction if a window closed mid-refresh.
  try {
    const refreshed = await readBook(ctx)
    if (digest(next) !== digest(refreshed)) return '项目清单刚刚又有变化，请刷新后核对。'
    const affected = Array.from(views).filter((v) => roots.some((dir) => same(dir, v.root)))
    const results = await Promise.allSettled(affected.map((v) => v.sync(refreshed)))
    if (results.some((r) => r.status === 'rejected'))
      return '项目已保存，部分目录暂未刷新，请重开项目或执行 /reload。'
    return ''
  } catch {
    return '项目已保存，部分目录暂未刷新，请重开项目或执行 /reload。'
  }
}
export function projects(ctx, root, snapshot) {
  async function put(req) {
    const book = await readBook(ctx)
    if (!req.id && req.revision) throw stale()
    const prev = req.id ? existing(book, req) : null
    const name = req.name.trim()
    if (!name || /[\x00-\x1f\x7f]/.test(name)) throw Error('请填写有效的项目名称。')
    if (book.items.some((g) => g.id !== req.id && g.name.toLowerCase() === name.toLowerCase()))
      throw Error('本地项目名称已存在。')
    const primary = req.folders?.[0]
    if (!primary || !path.isAbsolute(primary.path)) throw Error('请先选择主文件夹。')
    const issue = aliasError(primary.name)
    if (issue) throw Error(issue)
    const status = await inspect(primary.path)
    if (status) throw Error('主文件夹' + status + '，请重新选择。')
    const canonical = await realpath(primary.path)
    if (!same(canonical, root)) throw Error('主文件夹与当前项目位置不符，请选择实际路径后重试。')
    const owner = lookup(book, canonical)
    if (owner && owner.id !== req.id) throw Error('此主目录已归属「' + owner.name + '」，请直接编辑该项目。')
    const state = await snapshot()
    const shared = [...state.project.entries, ...state.inherited]
    // An identical shared entry already resolves natively. Do not replace it or duplicate it.
    const external = shared.filter(
      (r) =>
        !req.folders
          .slice(1)
          .some(
            (f) =>
              !r.git &&
              r.name === f.name &&
              same(r.path, f.path) &&
              r.description === f.description &&
              r.hidden === f.hidden,
          ),
    )
    const refs = await validate(
      req.folders.slice(1),
      prev?.folders ?? [],
      external,
      [...state.project.reserved, primary.name],
      canonical,
    )
    const item = {
      id: prev?.id ?? randomUUID(),
      revision: randomUUID(),
      name,
      folders: [{ ...rowData(primary), path: canonical }, ...refs],
    }
    const next = {
      items: prev ? book.items.map((g) => (g.id === prev.id ? item : g)) : [...book.items, item],
    }
    const previous = prev?.folders[0].path
    const warning = await publish(ctx, book, next, previous ? [canonical, previous] : [canonical])
    const response = { ...catalog(next), group: projectInfo(item), warning }
    try {
      const live = new Map((await ctx.reference.list()).data.map((r) => [r.name, r]))
      if (!refs.every((r) => sameSource(r, live.get(r.name))))
        response.warning = '已保存，请检查同名引用或执行 /reload 重新加载。'
    } catch {
      response.warning = '已保存，但无法确认引用是否刷新，请重新打开项目。'
    }
    return response
  }
  async function forget(req) {
    const book = await readBook(ctx)
    const group = existing(book, req)
    const next = { items: book.items.filter((g) => g.id !== req.id) }
    const warning = await publish(ctx, book, next, [group.folders[0].path])
    return { ...catalog(next), warning }
  }
  async function switchSession(req) {
    const book = await readBook(ctx)
    const project = existing(book, req)
    const [main, ...others] = project.folders
    if (!same(main.path, req.to) || !same(root, req.from) || !others.some((r) => same(r.path, req.from)))
      throw Error('当前会话与目标主目录不属于同一项目，请重新选择。')
    // OpenCode 2.6 ignores the location argument to ctx.reference.list(). Ask the
    // target's own loaded instance on both versions, immediately before moving.
    const target = Array.from(views).findLast((v) => same(v.root, main.path))
    if (!target) throw Error('新主目录尚未加载，请打开目标项目后再移动会话。')
    await target.sync(book)
    const live = await target.read()
    if (!views.has(target) || !others.every((f) => live.some((r) => r.name === f.name && sameSource(f, r))))
      throw Error('新主目录的引用尚未生效，未移动当前会话。')
    existing(await readBook(ctx), req)
    return moveCurrent(ctx, req)
  }
  return {
    catalog: async () => {
      checkScope(ctx)
      return catalog(await readBook(ctx))
    },
    put: (req) => exclusive(ctx, () => put(req)),
    forget: (req) => exclusive(ctx, () => forget(req)),
    switchSession: (req) => exclusive(ctx, () => switchSession(req)),
  }
}
