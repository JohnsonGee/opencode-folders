import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { ID } from '../src/contract.mjs'

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))

test('The repository and lockfile declare the MIT license without enabling npm publication', async () => {
  const lock = JSON.parse(await readFile(new URL('../package-lock.json', import.meta.url), 'utf8'))
  assert.equal(pkg.license, 'MIT')
  assert.equal(lock.packages[''].license, pkg.license)
  assert.equal(pkg.private, true)
  assert.ok(pkg.files.includes('LICENSE'))
  const license = await readFile(new URL('../LICENSE', import.meta.url), 'utf8')
  assert.match(license, /^Copyright \(c\) 2026 JohnsonGee$/m)
  assert.match(license, /Permission is hereby granted, free of charge/)
  assert.match(license, /THE SOFTWARE IS PROVIDED "AS IS"/)
})

test('Both Windows builds carry the project license and the separate Microsoft notice', async () => {
  const license = await readFile(new URL('../LICENSE', import.meta.url))
  const parserLicense = await readFile(new URL('../plugin/LICENSE-jsonc-parser.md', import.meta.url))
  assert.match(parserLicense.toString(), /^Copyright \(c\) Microsoft$/m)
  for (const dir of ['dist-rune26', 'dist-rune']) {
    const base = new URL('../' + dir + '/' + ID + '/', import.meta.url)
    const built = JSON.parse(await readFile(new URL('package.json', base), 'utf8'))
    assert.equal(built.license, pkg.license)
    assert.equal(built.private, pkg.private)
    assert.equal(built.version, pkg.version)
    assert.deepEqual(await readFile(new URL('LICENSE', base)), license)
    assert.deepEqual(await readFile(new URL('LICENSE-jsonc-parser.md', base)), parserLicense)
  }
})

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
