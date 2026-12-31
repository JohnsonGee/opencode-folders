import { constants } from 'node:fs'
import { access, realpath, stat } from 'node:fs/promises'
import path from 'node:path'

const pending = new Set()
const absolute = (dir) =>
  typeof dir === 'string' &&
  path.isAbsolute(dir) &&
  !/[\0\r\n]/.test(dir) &&
  (process.platform !== 'win32' || /^[A-Za-z]:[\\/]/.test(dir))
const same = (left, right) => absolute(left) && absolute(right) && path.relative(left, right) === ''
const local = (where) => where?.workspaceID == null && absolute(where?.directory)

// The plugin's Promise API has no session.active. busy is the last start, idle the last finish.
const busy = ({ time }) => time?.busy != null && (time.idle == null || time.busy > time.idle)

async function rootAt(api, sessionID, from) {
  let root
  try {
    root = await api.get({ sessionID })
  } catch {
    throw new Error('无法读取当前会话，请刷新后检查。')
  }
  if (root?.id !== sessionID || root.time?.archived != null) throw new Error('当前会话不存在或已归档。')
  if (root.parentID != null) throw new Error('请在主会话操作，不能单独移动子会话。')
  if (!local(root.location)) throw new Error('只支持移动本机工作目录中的会话。')
  if (!same(root.location.directory, from)) throw new Error('会话已切换目录，请刷新后再操作。')
  if (busy(root)) throw new Error('会话正在运行，请等它结束后再移动。')
  return root
}

// OpenCode also moves same-location children. Never issue a second move for them.
// Its child errors are logged instead of propagated, so retain the IDs to verify afterwards.
async function childrenAt(api, root) {
  const seen = new Set([root.id])
  const ids = []
  const directory = root.location.directory
  for (const parentID of seen) {
    let cursor
    const limit = 100
    do {
      let page
      try {
        page = await api.list(cursor ? { cursor, limit } : { parentID, directory, limit })
      } catch {
        throw new Error('无法核对子会话，暂未移动。')
      }
      if (!Array.isArray(page?.data)) throw new Error('无法核对子会话，暂未移动。')
      for (const child of page.data) {
        if (child.parentID !== parentID || seen.has(child.id) || !local(child.location)) continue
        if (!same(child.location.directory, directory)) continue
        if (busy(child)) throw new Error('有子会话正在运行，请等它结束后再移动。')
        seen.add(child.id)
        ids.push(child.id)
      }
      const next = page.cursor?.next
      if (next && next === cursor) throw new Error('子会话列表发生变化，请刷新后重试。')
      cursor = page.data.length === limit ? next : undefined
    } while (cursor)
  }
  return ids
}

async function destination(from, to) {
  if (!absolute(to)) throw new Error('请选择本机的完整目标目录。')
  let source, target
  try {
    source = await realpath(from)
    target = await realpath(to)
    if (!absolute(target) || !(await stat(target)).isDirectory()) throw new Error()
    await access(target, constants.R_OK)
  } catch {
    throw new Error('原目录或目标目录已失效、不可读或不在本机。')
  }
  if (same(source, target)) throw new Error('目标目录与当前目录相同。')
  return target
}

async function verify(api, id, directory) {
  try {
    const current = await api.get({ sessionID: id })
    if (current?.id !== id || !local(current.location)) return false
    return same(current.location.directory, directory)
  } catch {
    return false
  }
}

export async function moveCurrent(ctx, { sessionID, from, to }) {
  if (typeof sessionID !== 'string' || !sessionID.trim()) throw new Error('请先打开已有的主会话。')
  if (!local(ctx.location) || !same(ctx.location.directory, from)) {
    throw new Error('本机项目位置已变化，请重新打开资源文件夹。')
  }
  if (pending.has(sessionID)) throw new Error('正在移动当前会话，请勿重复操作。')
  pending.add(sessionID)
  try {
    const api = ctx.session
    const root = await rootAt(api, sessionID, from)
    const directory = await destination(from, to)
    const children = await childrenAt(api, root)
    // Source, busy state and ownership may have changed during filesystem and child checks.
    await rootAt(api, sessionID, from)
    let failed = false
    try {
      await api.move({ sessionID, directory })
    } catch {
      // A transport/child failure can happen after the root move has committed.
      failed = true
    }
    if (!(await verify(api, sessionID, directory))) {
      throw new Error('未确认当前会话已移至目标目录，请先刷新核对，避免重复移动。')
    }
    for (const id of children) {
      if (!(await verify(api, id, directory))) {
        throw Object.assign(new Error('主会话已移动，部分子会话未确认跟随，请检查。'), {
          moved: true,
          directory,
        })
      }
    }
    if (failed) {
      throw Object.assign(new Error('已确认主会话位置变更，但移动过程中出现异常，请核对关联会话。'), {
        moved: true,
        directory,
      })
    }
    return { moved: true, directory }
  } finally {
    pending.delete(sessionID)
  }
}
