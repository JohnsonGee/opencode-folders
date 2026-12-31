import { aliasError, suggest } from './contract.mjs'
const folderKey = (p) => p.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase()
export const otherScope = (scope) => (scope === 'local' ? 'project' : 'local')
export function sameEntry(a, b) {
  return (
    !a.git &&
    !b.git &&
    a.name === b.name &&
    folderKey(a.path) === folderKey(b.path) &&
    a.description === b.description &&
    a.hidden === b.hidden
  )
}
function inventory(state, scope, rows, visible = []) {
  const elsewhere = state[otherScope(scope)].entries.filter(
    (r) => !visible.some((other) => sameEntry(r, other)),
  )
  const all = [...elsewhere, ...state.inherited, ...rows]
  return {
    names: new Set([...state.project.reserved, ...all.map((r) => r.name)].map((n) => n.toLowerCase())),
    paths: new Set([state.root, ...all.map((r) => r.path)].map(folderKey)),
  }
}
export function incoming(paths, state, scope, rows) {
  const { names, paths: seen } = inventory(state, scope, rows)
  const added = []
  for (const path of paths) {
    if (seen.has(folderKey(path))) continue
    const name = suggest(path, names)
    added.push({ name, path, description: '', hidden: false })
    names.add(name.toLowerCase())
    seen.add(folderKey(path))
  }
  return added
}
export function errors(state, scope, rows) {
  if (!state) return []
  const { names, paths } = inventory(state, scope, [], rows)
  return rows.map((r) => {
    const key = r.name.toLowerCase(),
      folder = folderKey(r.path)
    const problem =
      aliasError(r.name) ||
      (names.has(key) ? '别名已被使用，请修改' : '') ||
      (paths.has(folder) ? '该文件夹已添加或是当前项目' : '')
    names.add(key)
    paths.add(folder)
    return problem
  })
}
