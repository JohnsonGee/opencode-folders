import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { ID } from '../src/contract.mjs'

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))

test('The GitHub package installs without a nested npm build', () => {
  // Git dependency preparation in pacote starts an npm subprocess. OpenCode's
  // standalone executable is not the Node runtime expected by that subprocess.
  assert.equal(pkg.name, ID)
  assert.equal(pkg.workspaces, undefined)
  for (const key of ['preinstall', 'install', 'postinstall', 'build', 'prepack', 'prepare']) {
    assert.equal(pkg.scripts?.[key], undefined, 'unexpected Git preparation trigger ' + key)
  }
  assert.ok(pkg.files.includes('plugin'))
  assert.equal(pkg.exports['.'], './plugin/server.mjs')
  assert.equal(pkg.exports['./gui-experimental'], './plugin/gui/plugin.toml')
})

test('The GitHub entrypoints are identical to the tested Windows 2.7 build', async () => {
  for (const file of ['server.mjs', 'gui/init.js', 'gui/plugin.toml', 'LICENSE-jsonc-parser.md']) {
    const installed = await readFile(new URL('../plugin/' + file, import.meta.url))
    const built = await readFile(new URL('../dist-rune/' + ID + '/' + file, import.meta.url))
    assert.deepEqual(installed, built)
  }
})
