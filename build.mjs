import { build } from 'esbuild'
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises'
import { ID } from './src/contract.mjs'

const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const common = { bundle: true, write: false, charset: 'utf8', legalComments: 'inline' }
const server = await build({
  ...common,
  entryPoints: ['src/server.mjs'],
  platform: 'node',
  format: 'esm',
  target: 'node22',
  mainFields: ['module', 'main'],
})
const gui = await build({
  ...common,
  entryPoints: ['src/rune.ts'],
  platform: 'neutral',
  format: 'cjs',
  target: 'es2022',
  external: ['@opencode/plugin', '@opencode/ui'],
})
for (const [out, contract, capability] of [
  ['dist-rune', '1.22', 'server-rpc'],
  ['dist-rune26', '1.21', 'server-write'],
]) {
  const folder = out + '/' + ID
  await mkdir(folder + '/gui', { recursive: true })
  await writeFile(folder + '/server.mjs', server.outputFiles[0].contents)
  await writeFile(folder + '/gui/init.js', gui.outputFiles[0].contents)
  await writeFile(
    folder + '/gui/plugin.toml',
    [
      'id = "opencode-folders"',
      'name = "OpenCode Folders"',
      'description = "Local projects and source folders · 本地项目与源文件夹"',
      'version = "' + pkg.version + '"',
      'contract = "' + contract + '"',
      'entry = "init.js"',
      'os = ["windows"]',
      'capabilities = ["' + capability + '", "process"]',
      '',
    ].join('\n'),
  )
  await writeFile(
    folder + '/package.json',
    JSON.stringify(
      {
        name: ID,
        type: 'module',
        version: pkg.version,
        description: pkg.description,
        license: pkg.license,
        private: true,
        exports: { '.': './server.mjs', './gui-experimental': './gui/plugin.toml' },
      },
      null,
      2,
    ) + '\n',
  )
  await copyFile('LICENSE', folder + '/LICENSE')
  const parserLicense = await readFile('node_modules/jsonc-parser/LICENSE.md', 'utf8')
  await writeFile(folder + '/LICENSE-jsonc-parser.md', parserLicense.replaceAll('\r\n', '\n'))
  console.log('Built ' + folder + ' · ' + contract)
}
// The GitHub install target is the least-privilege manifest for OpenCode 2.7.
await mkdir('plugin/gui', { recursive: true })
for (const file of ['server.mjs', 'gui/init.js', 'gui/plugin.toml', 'LICENSE-jsonc-parser.md']) {
  await copyFile('dist-rune/' + ID + '/' + file, 'plugin/' + file)
}
