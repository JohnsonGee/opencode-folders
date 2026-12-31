import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { realpath } from 'node:fs/promises'
import { moveCurrent } from '../src/move.mjs'

const from = await realpath(import.meta.dirname)
const to = await realpath(path.join(import.meta.dirname, '..', 'src'))
const input = { sessionID: 'session-main', from, to }

function fixture() {
  const main = { id: input.sessionID, location: { directory: from }, time: { busy: 1, idle: 2 } }
  const sessions = new Map([[main.id, main]])
  const moves = []
  const ctx = {
    location: { directory: from },
    session: {
      async get({ sessionID }) {
        return structuredClone(sessions.get(sessionID))
      },
      async list({ parentID }) {
        return { data: [...sessions.values()].filter((entry) => entry.parentID === parentID) }
      },
      async move({ sessionID, directory }) {
        moves.push({ sessionID, directory })
        sessions.get(sessionID).location.directory = directory
      },
    },
  }
  return { ctx, main, moves, sessions }
}

test('移动空闲主会话，调用一次官方接口并回读，拒绝旧来源再次提交', async () => {
  const { ctx, main, moves } = fixture()
  assert.deepEqual(await moveCurrent(ctx, input), { moved: true, directory: to })
  assert.equal(main.location.directory, to)
  await assert.rejects(moveCurrent(ctx, input), /已切换/)
  assert.deepEqual(moves, [{ sessionID: main.id, directory: to }])
})

test('拒绝子会话、归档会话、运行中会话和不同位置的会话', async () => {
  for (const [override, message] of [
    [{ parentID: 'parent' }, /子会话/],
    [{ time: { archived: 5 } }, /归档/],
    [{ time: { busy: 2 } }, /运行/],
    [{ time: { idle: 2, busy: 3 } }, /运行/],
    [{ location: { directory: to } }, /已切换/],
    [{ location: { directory: from, workspaceID: 'remote' } }, /本机/],
  ]) {
    const { ctx, main, moves } = fixture()
    Object.assign(main, override)
    await assert.rejects(moveCurrent(ctx, input), message)
    assert.equal(moves.length, 0)
  }
})

test('校验原上下文和目标路径，拒绝失效目录、普通文件及自身', async () => {
  const { ctx, moves } = fixture()
  await assert.rejects(moveCurrent(ctx, { ...input, sessionID: '' }), /已有/)
  await assert.rejects(moveCurrent(ctx, { ...input, from: to }), /位置/)
  for (const target of ['.', path.join(from, 'does-not-exist'), import.meta.filename, from]) {
    await assert.rejects(moveCurrent(ctx, { ...input, to: target }), /目录/)
  }
  ctx.location.workspaceID = 'remote'
  await assert.rejects(moveCurrent(ctx, input), /本机/)
  assert.equal(moves.length, 0)
})

test('从检查到提交之间会话开始运行，拒绝移动，同会话并发不重复执行', async () => {
  const { ctx, main, moves } = fixture()
  const list = ctx.session.list
  ctx.session.list = async () => {
    main.time.busy = 10
    return { data: [] }
  }
  await assert.rejects(moveCurrent(ctx, input), /运行/)
  assert.equal(moves.length, 0)
  ctx.session.list = list
  main.time.idle = 11
  const results = await Promise.allSettled([moveCurrent(ctx, input), moveCurrent(ctx, input)])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(moves.length, 1)
})

test('空闲子会话由宿主移动，忽略其他位置子会话，忙碌后代阻止迁移', async () => {
  const { ctx, main, moves, sessions } = fixture()
  const child = { id: 'child', parentID: main.id, location: { directory: from } }
  const grandchild = {
    id: 'grandchild',
    parentID: child.id,
    location: { directory: from },
    time: { busy: 1 },
  }
  const elsewhere = { id: 'elsewhere', parentID: main.id, location: { directory: to }, time: { busy: 2 } }
  for (const row of [child, grandchild, elsewhere]) sessions.set(row.id, row)
  await assert.rejects(moveCurrent(ctx, input), /子会话正在运行/)
  assert.equal(moves.length, 0)
  grandchild.time.idle = 2
  const move = ctx.session.move
  ctx.session.move = async (args) => {
    await move(args)
    child.location.directory = grandchild.location.directory = args.directory
  }
  assert.deepEqual(await moveCurrent(ctx, input), { moved: true, directory: to })
  assert.equal(moves.length, 1)
})

test('主会话成功但子会话未跟随时明确标注部分成功，不重复移动', async () => {
  const { ctx, main, moves, sessions } = fixture()
  sessions.set('child', { id: 'child', parentID: main.id, location: { directory: from } })
  await assert.rejects(moveCurrent(ctx, input), { moved: true, directory: to, message: /子会话未确认/ })
  assert.equal(moves.length, 1)
})

test('提交已返回但位置未变化时不报成功，提交报错但已移动时也回查', async () => {
  const { ctx, main } = fixture()
  ctx.session.move = async () => {}
  await assert.rejects(moveCurrent(ctx, input), /未确认/)
  ctx.session.move = async () => {
    main.location.directory = to
    throw new Error('simulated transport failure')
  }
  await assert.rejects(moveCurrent(ctx, input), { moved: true, directory: to, message: /已确认主会话/ })
})
