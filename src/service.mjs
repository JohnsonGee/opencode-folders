import path from 'node:path'
import { digest, inspect, network, validate, sameSource } from './folders.mjs'
import { setTimeout as delay } from 'node:timers/promises'
import { readProject, saveProject } from './project-config.mjs'
import { sameEntry } from './rows.mjs'
import { projects, lookup, observe, readBook, projectInfo, exclusive } from './projects.mjs'

const message = (e) => (e instanceof Error ? e.message : String(e?.message ?? e))
const conflict = '资源文件夹列表已经变化，请刷新后再保存。'

export async function createManager(ctx) {
  if (ctx.location.workspaceID != null) throw new Error('请连接本机的 OpenCode 服务。')
  const root = path.resolve(ctx.location.directory)
  const references = (book) => lookup(book, root)?.folders.slice(1) ?? []
  let local = references(await readBook(ctx))
  let needsReload = false
  async function reload() {
    needsReload = true
    await ctx.reference.reload()
    needsReload = false
  }
  await ctx.reference.transform((editor) => {
    for (const row of local) {
      // Existing configuration takes precedence over this machine's private list.
      if (editor.get(row.name)) continue
      editor.add(row.name, {
        type: 'local',
        path: row.path,
        ...(row.description ? { description: row.description } : {}),
        ...(row.hidden ? { hidden: true } : {}),
      })
    }
  })
  const live = async () => (await ctx.reference.list()).data
  async function synchronize(book) {
    const actual = references(book)
    if (needsReload || digest(actual) !== digest(local)) {
      local = actual
      await reload()
    }
  }
  const dispose = observe(ctx, root, synchronize)
  async function snapshot() {
    const book = await readBook(ctx)
    const group = lookup(book, root)
    await synchronize(book)
    let project
    let projectError = ''
    try {
      project = await readProject(root)
    } catch (err) {
      projectError = message(err)
      project = { revision: '', file: '', entries: [], reserved: [] }
    }
    const refs = await live()
    const active = new Map(refs.map((r) => [r.name, r]))
    const matched = new Set()
    async function decorate(rows) {
      return Promise.all(
        rows.map(async (row) => {
          // A reference imported from project JSON may resolve in both views.
          const exists = sameSource(row, active.get(row.name))
          if (exists) matched.add(row.name)
          return {
            ...row,
            status: network(row.path) ? '网络路径未自动检测' : await inspect(row.path),
            active: exists,
          }
        }),
      )
    }
    const localEntries = await decorate(local)
    const projectEntries = await decorate(project.entries)
    const inherited = refs
      .filter((r) => !matched.has(r.name))
      .map((r) => ({
        name: r.name,
        path: r.path,
        description: r.description ?? '',
        hidden: !!r.hidden,
        git: r.source.type === 'git',
      }))
    return {
      root,
      rootStatus: await inspect(root),
      group: group ? projectInfo(group) : null,
      local: { entries: localEntries },
      project: { ...project, entries: projectEntries, error: projectError },
      inherited,
    }
  }
  async function save({ root: requested, scope, revision, entries }) {
    if (requested !== root || scope !== 'project') throw new Error('项目位置已变化，请重新打开管理窗口。')
    const before = await snapshot()
    if (before.project.error) throw new Error(before.project.error)
    if (revision !== before.project.revision) throw new Error(conflict)
    const clean = await validate(
      entries,
      before.project.entries,
      [...before.local.entries.filter((r) => !entries.some((e) => sameEntry(e, r))), ...before.inherited],
      before.project.reserved,
      root,
    )
    const saved = await saveProject(root, revision, clean)
    // Storage and the host's live registry have distinct lifetimes. Never retry a committed write
    // as if it failed. In particular, OpenCode watches project JSONC asynchronously.
    try {
      const oldNames = before.project.entries
        .filter((row) => row.active && ![...clean, ...before.local.entries].some((r) => r.name === row.name))
        .map((row) => row.name)
      let confirmed = false
      for (const wait of [0, 80, 170, 300, 500, 800]) {
        if (wait) await delay(wait)
        await reload()
        const refs = new Map((await live()).map((r) => [r.name, r]))
        if (clean.every((r) => sameSource(r, refs.get(r.name))) && !oldNames.some((n) => refs.has(n))) {
          confirmed = true
          break
        }
      }
      const state = await snapshot()
      return {
        state,
        warning:
          saved.warning ||
          (confirmed ? '' : '已保存，但当前引用与配置还不一致。请刷新检查同名引用，或在输入框执行 /reload。'),
      }
    } catch (e) {
      return { warning: '已保存，重新读取失败。请执行 /reload 后重新检查。' + message(e) }
    }
  }
  return {
    list: () => exclusive(ctx, async () => ({ state: await snapshot() })),
    save: (req) => exclusive(ctx, () => save(req)),
    ...projects(ctx, root, snapshot),
    dispose,
  }
}
