import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, open, readFile, readdir, realpath, rename, rmdir, unlink } from 'node:fs/promises'
import { homedir, hostname } from 'node:os'
import path from 'node:path'
import { applyEdits, createScanner, parseTree, SyntaxKind } from 'jsonc-parser'
import { aliasError } from './contract.mjs'

const candidates = ['.opencode/opencode.jsonc', '.opencode/opencode.json', 'opencode.jsonc', 'opencode.json']
const variable = /\{(?:file|env):/i
const aliasOK = (name) => typeof name === 'string' && !aliasError(name)
const conflict = () => new Error('项目配置已被其他窗口或程序修改，请重新加载后再保存。')

async function inspect(file) {
  try {
    return await lstat(file)
  } catch (err) {
    if (err.code === 'ENOENT') return undefined
    throw err
  }
}

async function locate(root) {
  if (typeof root !== 'string' || !path.isAbsolute(root)) throw new Error('无法确定项目目录。')
  const base = await realpath(root)
  const global = path.join(process.env.XDG_CONFIG_HOME || path.join(homedir(), '.config'), 'opencode')
  if (!path.relative(global, base)) throw new Error('当前目录为 OpenCode 全局配置，禁止作为项目配置写入。')
  const sub = await inspect(path.join(base, '.opencode'))
  if (sub?.isSymbolicLink()) throw new Error('项目的 .opencode 是链接，不支持写入。')
  for (const name of candidates) {
    if (name.startsWith('.') && !sub?.isDirectory()) continue
    const file = path.join(base, name)
    const stat = await inspect(file)
    if (!stat) continue
    if (!stat.isFile() || stat.nlink !== 1 || path.relative(file, await realpath(file)) !== '') {
      throw new Error('请使用常规项目配置文件，不支持链接或特殊文件。')
    }
    return { file, stat }
  }
  return { file: path.join(base, 'opencode.jsonc') }
}

function fields(node) {
  if (node?.type !== 'object') throw new Error('项目配置及 references 必须是 JSON 对象。')
  const values = new Map()
  for (const property of node.children) {
    const [key, value] = property.children
    if (values.has(key.value)) throw new Error('项目配置中存在重复键，请修复后重试。')
    values.set(key.value, value)
  }
  return values
}

function decode(text, file) {
  const errors = []
  const tree = parseTree(text, errors, { allowTrailingComma: true })
  if (errors.length || !tree) {
    const line = text.slice(0, errors[0]?.offset ?? 0).split('\n').length
    throw new Error(`项目配置第 ${line} 行附近的 JSON 格式有误，请修复后重试。`)
  }
  const refs = fields(tree).get('references')
  const source = refs ? fields(refs) : new Map()
  const entries = []
  const reserved = []
  for (const [name, node] of source) {
    const object = node.type === 'object' ? fields(node) : undefined
    const shorthand = node.type === 'string' && /^[./~]/.test(node.value)
    const raw = shorthand ? node.value : object?.get('path')?.value
    const desc = object?.get('description')
    const hidden = object?.get('hidden')
    // Never rewrite remote repositories, variable substitutions or unknown shapes.
    if (
      !aliasOK(name) ||
      object?.has('repository') ||
      !raw ||
      typeof raw !== 'string' ||
      (desc && desc.type !== 'string') ||
      (hidden && hidden.type !== 'boolean') ||
      variable.test(raw) ||
      variable.test(desc?.value) ||
      raw.includes('\0')
    ) {
      reserved.push(name)
      continue
    }
    entries.push({
      name,
      path: raw.startsWith('~/') ? path.join(homedir(), raw.slice(2)) : path.resolve(path.dirname(file), raw),
      description: desc?.value ?? '',
      hidden: hidden?.value ?? false,
    })
  }
  return { tree, refs, source, entries, reserved }
}

async function snapshot(root) {
  const { file, stat } = await locate(root)
  const bytes = stat ? await readFile(file) : Buffer.alloc(0)
  const raw = bytes.toString('utf8')
  if (!Buffer.from(raw, 'utf8').equals(bytes)) throw new Error('项目配置必须使用 UTF-8 编码。')
  const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : ''
  const text = stat ? raw.slice(bom.length) : '{}\n'
  const revision = createHash('sha256')
    .update(file)
    .update(stat ? '\x01' : '\x00')
    .update(bytes)
    .digest('hex')
  const parsed = decode(text, file)
  return {
    ...parsed,
    text,
    stat,
    bom,
    info: { file, revision, entries: parsed.entries, reserved: parsed.reserved },
  }
}

export async function readProject(root) {
  return (await snapshot(root)).info
}

function relative(file, folder) {
  const rel = path.relative(path.dirname(file), folder).split(path.sep).join('/')
  if (!rel) return '.'
  return rel.startsWith('.') || path.isAbsolute(rel) ? rel : './' + rel
}

function validate(entries, reserved) {
  if (!Array.isArray(entries)) throw new Error('无效的项目文件夹列表。')
  const taken = new Set(reserved)
  for (const row of entries) {
    if (!aliasOK(row?.name)) throw new Error('引用别名格式不正确。')
    if (taken.has(row.name)) throw new Error(`别名 @${row.name} 已被占用。`)
    taken.add(row.name)
    if (
      typeof row.path !== 'string' ||
      !path.isAbsolute(row.path) ||
      row.path.includes('\0') ||
      typeof row.description !== 'string' ||
      typeof row.hidden !== 'boolean'
    ) {
      throw new Error('无效的项目文件夹信息。')
    }
    if (variable.test(row.path) || variable.test(row.description))
      throw new Error('共享引用不能包含配置变量。')
  }
}

// Edit only the changed tokens. Removing a property through jsonc-parser.modify
// can consume the comments belonging to its neighbours.
function render(doc, rows) {
  const {
    tree,
    refs,
    text,
    source,
    entries,
    info: { file },
  } = doc
  const edits = []
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const unit = text.match(/\n([ \t]+)"/)?.[1] ?? '  '
  const indent = (node) =>
    text.slice(text.lastIndexOf('\n', node.offset) + 1, node.offset).match(/^[ \t]*/)[0]
  const pretty = (value, pad) => JSON.stringify(value, null, unit).replaceAll('\n', eol + pad)
  const replace = (node, content) => edits.push({ offset: node.offset, length: node.length, content })
  const scanner = createScanner(text, true)
  function comma(node) {
    scanner.setPosition(node.offset + node.length)
    return scanner.scan() === SyntaxKind.CommaToken ? scanner.getTokenOffset() : -1
  }
  function patchObject(node, remove, add) {
    const keep = node.children.filter((p) => !remove.has(p.children[0].value))
    const trailing = node.children.length && comma(node.children.at(-1)) !== -1
    for (const prop of node.children) {
      const drop = remove.has(prop.children[0].value)
      if (!drop && (prop !== keep.at(-1) || trailing)) continue
      const index = comma(prop)
      if (drop) {
        const start = text.lastIndexOf('\n', prop.offset) + 1
        const end = prop.offset + prop.length
        const lineEnd = text.indexOf('\n', end)
        if (
          lineEnd >= 0 &&
          !text.slice(start, prop.offset).trim() &&
          /^[ \t,\r]*$/.test(text.slice(end, lineEnd)) &&
          index < lineEnd
        ) {
          edits.push({ offset: start, length: lineEnd - start + 1, content: '' })
          continue
        }
        replace(prop, '')
      }
      if (index !== -1) edits.push({ offset: index, length: 1, content: '' })
    }
    if (!add.length) return
    const pad = indent(node) + unit
    const added = add.map(([key, value]) => JSON.stringify(key) + ': ' + pretty(value, pad))
    const separator = keep.length || trailing ? ',' : ''
    const tail = text.slice(node.offset + 1, node.offset + node.length - 1)
    const suffix = /^[ \t]*\r?\n/.test(tail) ? '' : eol + (keep.length ? pad : indent(node))
    edits.push({
      offset: node.offset + 1,
      length: 0,
      content: eol + pad + added.join(',' + eol + pad) + separator + suffix,
    })
  }
  const fresh = (row) => ({
    path: relative(file, row.path),
    ...(row.description && { description: row.description }),
    ...(row.hidden && { hidden: true }),
  })
  if (!refs) {
    if (!rows.length) return text
    patchObject(tree, new Set(), [
      ['references', Object.fromEntries(rows.map((row) => [row.name, fresh(row)]))],
    ])
    return applyEdits(text, edits)
  }
  const used = new Set(rows.map((row) => row.name))
  const old = new Map(entries.map((row) => [row.name, row]))
  const additions = []
  for (const row of rows) {
    const prior = old.get(row.name) ?? [...old.values()].find((r) => !used.has(r.name) && r.path === row.path)
    if (!prior) {
      additions.push([row.name, fresh(row)])
      continue
    }
    old.delete(prior.name)
    const value = source.get(prior.name)
    if (prior.name !== row.name) replace(value.parent.children[0], JSON.stringify(row.name))
    const changed = ['path', 'description', 'hidden'].filter((k) => row[k] !== prior[k])
    if (!changed.length) continue
    if (value.type === 'string') {
      replace(value, pretty(fresh(row), indent(value)))
      continue
    }
    const props = fields(value)
    const added = []
    const removed = new Set()
    for (const key of changed) {
      const next = key === 'path' ? relative(file, row.path) : row[key]
      if (!next) removed.add(key)
      else if (props.has(key)) replace(props.get(key), JSON.stringify(next))
      else added.push([key, next])
    }
    patchObject(value, removed, added)
  }
  patchObject(refs, new Set(old.keys()), additions)
  return applyEdits(text, edits)
}

// Exclusive directory creation serializes writers across processes. The only
// child is the pending write. Never clear an unknown owner's files.
const machine = createHash('sha256').update(hostname()).digest('hex').slice(0, 16)
async function acquire(lock) {
  try {
    await mkdir(lock, { mode: 0o700 })
    return
  } catch (err) {
    if (err.code !== 'EEXIST') throw err
  }
  const busy = new Error('项目配置正在保存，请稍后重试。')
  const stat = await inspect(lock)
  if (!stat?.isDirectory() || Date.now() - stat.mtimeMs < 30000) throw busy
  const files = await readdir(lock)
  if (files.length) {
    const marker = /^([a-f0-9]{16})\.(\d+)\.[a-f0-9-]{36}\.tmp$/.exec(files[0])
    if (files.length !== 1 || marker?.[1] !== machine) throw busy
    try {
      process.kill(Number(marker[2]), 0) // Probe existence only.
      throw busy
    } catch (err) {
      if (err.code !== 'ESRCH') throw busy
    }
    await unlink(path.join(lock, files[0]))
  }
  await rmdir(lock)
  await mkdir(lock, { mode: 0o700 })
}

export async function saveProject(root, revision, entries) {
  const doc = await snapshot(root)
  if (doc.info.revision !== revision) throw conflict()
  validate(entries, doc.reserved)
  const text = render(doc, entries)
  if (text === doc.text) return doc.info
  const { file } = doc.info
  const checked = decode(text, file)
  const actual = new Map(checked.entries.map((item) => [item.name, item]))
  if (
    checked.entries.length !== entries.length ||
    checked.reserved.length !== doc.reserved.length ||
    entries.some((row) => {
      const item = actual.get(row.name)
      return (
        !item ||
        path.relative(item.path, row.path) ||
        row.description !== item.description ||
        row.hidden !== item.hidden
      )
    })
  ) {
    throw new Error('项目配置校验失败，未写入。')
  }

  const lock = file + '.opencode-folders.lock'
  const tmp = path.join(lock, `${machine}.${process.pid}.${randomUUID()}.tmp`)
  await acquire(lock)
  let committed = false
  let warning = ''
  try {
    const handle = await open(tmp, 'wx', doc.stat ? doc.stat.mode & 0o777 : 0o600)
    try {
      await handle.writeFile(doc.bom + text, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    if ((await readProject(root)).revision !== revision) throw conflict()
    await rename(tmp, file)
    committed = true
  } finally {
    if (!committed) await unlink(tmp).catch(() => {})
    try {
      await rmdir(lock)
    } catch {
      warning = '配置已写入，未能清理临时锁。请检查目录权限。'
    }
  }
  try {
    const result = await readProject(root)
    return warning ? { ...result, warning } : result
  } catch {
    return { warning: '项目配置已写入，但未能回读。请刷新后检查。' }
  }
}
