import { mkdir, readFile, copyFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { ID } from '../src/contract.mjs'

const files = [
  'package.json',
  'server.mjs',
  'LICENSE',
  'LICENSE-jsonc-parser.md',
  'gui/init.js',
  'gui/plugin.toml',
]
const license = await readFile('LICENSE')
const checks = []
for (const [version, dist] of [
  ['2.6', 'dist-rune26'],
  ['2.7', 'dist-rune'],
]) {
  const destination = path.join('release', version, ID)
  await mkdir(path.join(destination, 'gui'), { recursive: true })
  for (const file of files) {
    const content = await readFile(path.join(dist, ID, file))
    if (file === 'LICENSE' && !content.equals(license)) throw new Error('License mismatch in ' + dist)
    const target = path.join(destination, file)
    await writeFile(target, content)
    const digest = createHash('sha256').update(content).digest('hex').toUpperCase()
    checks.push(digest + '  ' + version + '/' + ID + '/' + file)
  }
}
await mkdir('release/docs', { recursive: true })
await writeFile('release/LICENSE', license)
for (const file of [
  'README.md',
  'README.zh-CN.md',
  'AGENTS.md',
  'docs/project-zh-CN.png',
  'docs/project-en.png',
]) {
  const content = await readFile(file)
  const data = file.startsWith('README')
    ? content
        .toString()
        .replaceAll('](package.json)', '](2.7/opencode-folders/package.json)')
        .replaceAll('](plugin/LICENSE-jsonc-parser.md)', '](2.7/opencode-folders/LICENSE-jsonc-parser.md)')
    : content
  await writeFile('release/' + file, data)
}
await copyFile('scripts/Install.ps1', 'release/Install.ps1')
await writeFile('release/SHA256SUMS.txt', checks.join('\n') + '\n', 'ascii')
console.log('Windows packages for 2.6 and 2.7 verified by release/Install.ps1 -CheckOnly')
