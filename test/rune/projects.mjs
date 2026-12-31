// Checks local-project actions with the real desktop and a fresh isolated Drive profile.
// Examples: node projects.mjs --trust; node projects.mjs --trust --sidebar --v26.
// --host checks only the selected native layout, --fast omits PNG capture.
// --english and --dark exercise the English labels and dark theme respectively.
import { run } from './host.mjs'
import { setTimeout as delay } from 'node:timers/promises'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import path from 'node:path'
const has = (option) => process.argv.includes(option)
const vertical = has('--sidebar')
const english = has('--english')
const group = english ? 'Product review' : '产品联调'
const text = (zh, en) => (english ? en : zh)
const newProject = text(/^新建本地项目$/, /^New local project$/)
const projectHeading = text(/^本地项目/, /^Local projects/)
await run(
  async ({ project, folders, api, rpc, shot, waitFor, restart }) => {
    const tree = async () => (await rpc('ui.snapshot')).nodes
    const select = async (matcher, index = 0) => {
      const nodes = await tree()
      const match =
        typeof matcher === 'string' ? (n) => n.id === matcher : (n) => n.label && matcher.test(n.label)
      const candidates = nodes.filter(match)
      const actionable = candidates.filter((n) =>
        ['button', 'menuitem', 'option', 'tab', 'checkbox'].includes(n.role),
      )
      return actionable[index] ?? candidates[index]
    }
    const nodeFor = async (matcher, index = 0) => {
      try {
        return await waitFor(() => select(matcher, index), Boolean, 4000)
      } catch {
        throw Error('找不到控件 ' + matcher + ' #' + index)
      }
    }
    const click = async (matcher, index = 0) => {
      const n = await nodeFor(matcher, index)
      await rpc('ui.focus', { target: n.element })
      await delay(220)
    }
    const fill = async (id, text) => {
      await click(id)
      assert((await rpc('ui.state')).focused.editor, '输入框未获焦 ' + id)
      await rpc('ui.press', { key: 'a', modifiers: { ctrl: true } })
      await rpc('ui.type', { text })
      await delay(130)
    }
    const approve = async () => {
      const snapshot = await tree()
      if (!snapshot.some((n) => n.id === 'plugin-trust-card')) return
      assert(has('--trust') && snapshot.some((n) => n.label?.includes('opencode-folders')))
      await click(text(/^启用$/, /^Enable( plugin)?$/))
      await delay(500)
    }
    const goHome = async () => {
      if (await select('home-page')) return
      await click((await select('home')) ? 'home' : text(/^主页$/, /^Home$/))
      await delay(400)
    }
    const projectList = async () => {
      if (!vertical && has('--v26')) {
        if (!(await select(newProject))) await click(projectHeading)
      } else if (!vertical) {
        await goHome()
        const all = text(/^全部本地项目$/, /^All local projects$/)
        if (!(await select(newProject)) && (await select(all))) await click(all)
      }
      await nodeFor(projectHeading)
      await nodeFor(newProject)
    }
    const namePattern = new RegExp('^' + group + '$')
    const morePattern = new RegExp(
      english ? '^More actions for ' + group + '$' : '^' + group + ' 的更多操作$',
    )
    const chooseSettings = async () => {
      await click(morePattern)
      await shot('menu')
      await click(text(/^本地项目设置$/, /^Local project settings$/))
      await nodeFor('project_name')
      await delay(240)
    }
    const confirmSave = async () => {
      await click(text(/^保存$/, /^Save$/))
      await waitFor(tree, (nodes) => !nodes.some((n) => n.id === 'project_name'), 5000)
      await delay(300)
      if (!vertical && has('--v26') && !(await select(morePattern))) await projectList()
    }
    const verifyDraft = async (dir) => {
      const name = path.basename(dir)
      await waitFor(
        tree,
        (nodes) =>
          nodes.some((n) => n.parent === 'project' && n.label === name) ||
          (nodes.some((n) => n.id === 'prompt') &&
            nodes.some((n) => n.label === dir && n.parent?.includes('location-path'))),
        5000,
      )
    }
    const verifyUnchanged = async () => {
      for (const dir of folders) {
        const content = await readFile(path.join(dir, 'README.md'), 'utf8')
        assert.equal(content, 'Temporary Rune test fixture.')
      }
    }
    const verifyReferences = async (dir, expected) => {
      return waitFor(
        async () => (await api('reference', undefined, dir)).data,
        (rows) => (expected ? rows.length === 1 && rows[0].path === expected : rows.length === 0),
        5000,
      )
    }
    const verifyMention = async (dir, ref, screenshot) => {
      const [row] = await verifyReferences(dir, ref)
      await click('prompt')
      await rpc('ui.type', { text: '@' + row.name })
      const option = await nodeFor('mention-reference:' + ref)
      assert.equal(option.role, 'option')
      assert.equal(option.label, '@' + row.name)
      await shot(screenshot)
      await rpc('ui.focus', { target: option.element })
      await waitFor(tree, (nodes) => !nodes.some((n) => n.id === 'mentions'))
    }
    try {
      await approve()
      const draft = await shot('draft')
      if (vertical)
        assert(
          draft.some((n) => n.id === 'sidebar'),
          '侧栏未显示',
        )
      if (has('--host')) {
        if (!has('--v26')) {
          await goHome()
          await shot('home')
        }
        await restart()
        await nodeFor('prompt')
        console.log('PASS isolated host reopen')
        return
      }
      await projectList()
      await shot('projects')
      await click(newProject)
      await nodeFor('project_name')
      await shot('create')
      await click(text(/^粘贴路径$/, /^Paste paths$/))
      await waitFor(
        () => rpc('ui.state'),
        (s) => s.focused.editor,
      )
      await rpc('ui.type', { text: folders.join('\n') })
      await click(text(/^加入列表$/, /^Add to list$/))
      await fill('project_name', group)
      await shot('preview')
      await confirmSave()
      await nodeFor(morePattern)
      await shot('created')
      console.log('PASS created a project with two local folders')
      await click(namePattern)
      await verifyDraft(folders[0])
      await shot('first-draft')
      await verifyReferences(project, null)
      await verifyMention(folders[0], folders[1], 'first-mention')
      await projectList()
      await chooseSettings()
      await shot('settings')
      const primary = text(/^设为主要$/, /^Set as primary$/)
      if (!(await select(primary))) await click(/^产品 文档$/)
      await shot('edit-folder')
      await click(primary)
      await shot('switched')
      await confirmSave()
      await click(namePattern)
      await verifyDraft(folders[1])
      await shot('second-draft')
      await verifyReferences(folders[0], null)
      await verifyMention(folders[1], folders[0], 'second-mention')
      console.log('PASS opened native drafts before and after changing the primary folder')
      await restart()
      await approve()
      await projectList()
      await nodeFor(morePattern)
      await shot('reopened')
      await click(namePattern)
      await verifyDraft(folders[1])
      await projectList()
      await click(morePattern)
      await click(text(/^移除本地项目$/, /^Remove local project$/))
      await shot('confirm-remove')
      await click(text(/^确认移除$/, /^Remove$/))
      await waitFor(tree, (nodes) => !nodes.some((n) => n.label && morePattern.test(n.label)))
      await verifyReferences(folders[1], null)
      await verifyUnchanged()
      await shot('removed')
      console.log('PASS project restored on reopen; removal kept both folders unchanged')
    } catch (e) {
      await shot('failure').catch(() => {})
      throw e
    }
  },
  { vertical, clean: true },
)
