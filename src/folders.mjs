import path from 'node:path'
import { realpath, stat, access } from 'node:fs/promises'
import { constants } from 'node:fs'
import { createHash } from 'node:crypto'
import { aliasError } from './contract.mjs'
const fold = (value) => (process.platform === 'win32' ? value.toLowerCase() : value)
export const keyOf = (value) => fold(path.resolve(value))
export const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

export const network = (p) => process.platform === 'win32' && /^[\\/]{2}/.test(p)

export function sameSource(row, ref) {
  return (
    ref?.source?.type === 'local' &&
    keyOf(row.path) === keyOf(ref.path) &&
    (ref.description ?? '') === row.description &&
    !!ref.hidden === row.hidden
  )
}
async function checkFolder(folder) {
  try {
    const info = await stat(folder)
    if (!info.isDirectory()) return '路径不是文件夹'
    await access(folder, constants.R_OK)
    return ''
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return '文件夹不存在'
    if (e.code === 'EACCES' || e.code === 'EPERM') return '没有读取权限'
    return '无法访问文件夹'
  }
}
// Do not contact a file server just because an existing project lists a UNC reference.
async function timed(probe, fallback) {
  let timer
  try {
    return await Promise.race([
      probe,
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(fallback), 2500)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}
export const inspect = (folder) => timed(checkFolder(folder), '检查文件夹超时')
const identity = async (p) =>
  network(p)
    ? keyOf(p)
    : keyOf(
        await timed(
          realpath(p).catch(() => p),
          p,
        ),
      )
export async function validate(rows, current, others, reserved, root) {
  if (!Array.isArray(rows)) throw new Error('未收到文件夹列表。')
  const names = new Set([...reserved, ...others.map((r) => r.name)].map((n) => n.toLowerCase()))
  const folders = new Set(await Promise.all([root, ...others.map((r) => r.path)].map(identity)))
  const oldPaths = new Set(current.map((r) => keyOf(r.path)))
  const clean = []
  for (const row of rows) {
    if (
      !row ||
      !['name', 'path', 'description'].every((k) => typeof row[k] === 'string') ||
      typeof row.hidden !== 'boolean' ||
      !path.isAbsolute(row.path) ||
      /[\0\r\n]/.test(row.path)
    ) {
      throw new Error('请使用文件夹的完整路径，并检查别名和用途。')
    }
    const { name, hidden } = row
    const issue = aliasError(name)
    if (issue) throw new Error(issue)
    const lower = name.toLowerCase()
    if (names.has(lower)) throw new Error('别名 @' + name + ' 已被占用，请换一个别名。')
    names.add(lower)
    const folder = path.resolve(row.path)
    if (process.platform === 'win32' && !/^(?:[A-Za-z]:[\\/]|\\\\[^?\\.]+)/.test(row.path))
      throw new Error('请选择有效的 Windows 文件夹。')
    const actual = await identity(folder)
    if (folders.has(actual)) throw new Error('已添加该文件夹，或它就是当前项目目录。请检查 @' + name + '。')
    folders.add(actual)
    // A disconnected drive should not prevent removing another, unrelated reference.
    if (!oldPaths.has(keyOf(folder))) {
      const issue = await inspect(folder)
      if (issue) throw new Error('@' + name + ' ' + issue + '，请重新选择。')
    }
    clean.push({ name, path: folder, description: row.description, hidden })
  }
  return clean
}
