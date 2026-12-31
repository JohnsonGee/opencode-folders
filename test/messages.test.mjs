import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { translate } from '../src/messages.mjs'

const chinese = /[\u4e00-\u9fff]/
const modules = ['projects', 'project-config', 'server', 'move', 'folders', 'service', 'contract', 'rows']

test('all static backend and validation messages have English text', () => {
  // These fragments occur only in messages assembled around user input. They
  // are exercised as complete strings below, rather than translated on their own.
  const fragments = new Set([
    '主文件夹',
    '，请重新选择。',
    '此主目录已归属「',
    '」，请直接编辑该项目。',
    '别名 @',
    ' 已被占用，请换一个别名。',
    '已添加该文件夹，或它就是当前项目目录。请检查 @',
  ])
  for (const mod of modules) {
    const source = readFileSync(new URL('../src/' + mod + '.mjs', import.meta.url), 'utf8')
    const strings = source.matchAll(/(['"`])([^'"`\r\n]*[\u4e00-\u9fff][^'"`\r\n]*)\1/g)
    for (const [, , literal] of strings) {
      if (fragments.has(literal)) continue
      const sample = literal.replace('${line}', '42').replace('${row.name}', 'docs')
      assert.doesNotMatch(translate(sample), chinese, mod + ': ' + literal)
    }
  }
})

test('formatted messages retain line numbers, aliases and project names as data', () => {
  assert.match(translate('项目配置第 257 行附近的 JSON 格式有误，请修复后重试。'), /JSON near line 257/)
  assert.equal(
    translate('此主目录已归属「A 项目 $&」，请直接编辑该项目。'),
    'This primary folder already belongs to “A 项目 $&”. Edit that project instead.',
  )
  assert.equal(translate('别名 @docs 已被占用。'), 'The alias @docs is already in use.')
  assert.equal(
    translate('别名 @说明 已被占用，请换一个别名。'),
    'The alias @说明 is already in use. Choose another alias.',
  )
  assert.match(translate('已添加该文件夹，或它就是当前项目目录。请检查 @docs。'), /^Check @docs\./)
})

test('all folder check errors translate in isolation and in both types of validation error', () => {
  for (const status of [
    '路径不是文件夹',
    '文件夹不存在',
    '没有读取权限',
    '无法访问文件夹',
    '检查文件夹超时',
  ]) {
    assert.doesNotMatch(translate(status), chinese)
    assert.doesNotMatch(translate('主文件夹' + status + '，请重新选择。'), chinese)
    const shown = translate('@docs ' + status + '，请重新选择。')
    assert.doesNotMatch(shown, chinese)
    assert.match(shown, /@docs/)
  }
})

test('conflicting edits distinguish local projects from shared settings', () => {
  assert.match(translate('项目已在其他窗口更改，请刷新后重试。'), /project changed in another window/i)
  assert.match(translate('项目配置已被其他窗口或程序修改，请重新加载后再保存。'), /project configuration/i)
  assert.match(translate('资源文件夹列表已经变化，请刷新后再保存。'), /folder list has changed/i)
})

test('preserves raw system messages and distinguishes a completed write from a refresh failure', () => {
  const prefix = '已保存，重新读取失败。请执行 /reload 后重新检查。'
  const osMessage = 'EACCES: D:\\资料\\book.json'
  for (const s of [osMessage, 'No such file', 'constructor', '未识别的错误', ''])
    assert.equal(translate(s), s)
  assert.ok(translate(prefix + osMessage).endsWith(osMessage))
  const notice = translate(prefix + '项目配置必须使用 UTF-8 编码。')
  assert.match(notice, /Saved\..*\/reload.*UTF-8/)
  assert.doesNotMatch(notice, chinese)
})
