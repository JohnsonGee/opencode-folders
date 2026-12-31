export const ID = 'opencode-folders'
const string = { type: 'string' }
const shape = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})
const row = shape({ name: string, path: string, description: string, hidden: { type: 'boolean' } })
export const rpc = {
  id: ID,
  methods: {
    catalog: { input: shape({}), output: { type: 'object' } },
    put: {
      input: shape({
        id: string,
        revision: string,
        name: string,
        folders: { type: 'array', items: row },
      }),
      output: { type: 'object' },
    },
    forget: { input: shape({ id: string, revision: string }), output: { type: 'object' } },
    switchSession: {
      input: shape({ id: string, revision: string, sessionID: string, from: string, to: string }),
      output: { type: 'object' },
    },
    list: { input: shape({}), output: { type: 'object' } },
    save: {
      input: shape({
        root: string,
        scope: { type: 'string', enum: ['project'] },
        revision: string,
        entries: { type: 'array', items: row },
      }),
      output: { type: 'object' },
    },
  },
  events: {},
}

export function aliasError(name) {
  if (!name) return '请填写别名'
  if (name === '__proto__' || /[\s,@\x60/\\\x00-\x1f\x7f]|\{(?:env|file):/i.test(name))
    return '别名不能包含空格、@、斜线、逗号、反引号或配置变量'
  return ''
}
export function suggest(path, taken) {
  const base = path.split(/[\\/]/).filter(Boolean).pop() ?? ''
  const clean = base.replace(/[^\p{L}\p{N}_.-]+/gu, '-').replace(/^[.\-]+|[.\-]+$/g, '')
  const stem = aliasError(clean) ? 'folder' : clean
  let name = stem
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = stem + '-' + n
  return name
}
export function rowData({ name, path, description, hidden }) {
  return { name, path, description, hidden }
}
