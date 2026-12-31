import { ID, rpc } from './contract.mjs'
import { createManager } from './service.mjs'

export default {
  id: ID,
  async setup(ctx) {
    if (ctx.location.workspaceID != null) return
    const manager = await createManager(ctx)
    const handler = (method) => async (input) => {
      try {
        return { ok: true, ...(await manager[method](input)) }
      } catch (error) {
        return {
          ok: false,
          error: error?.message ?? '无法处理资源文件夹，请检查目录和访问权限。',
          ...(error?.moved === true ? { moved: true, directory: error.directory } : {}),
        }
      }
    }
    try {
      await ctx.rpc.register(
        rpc,
        Object.fromEntries(Object.keys(rpc.methods).map((method) => [method, handler(method)])),
      )
      return () => manager.dispose()
    } catch (error) {
      manager.dispose()
      throw error
    }
  },
}
