// Check against each contract separately without installing an extra OpenCode runtime.
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, realpath } from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
const base = await realpath(tmpdir())
const staging = await mkdtemp(path.join(base, 'opencode-folders-types-'))
try {
  for (const version of ['2.6.0', '2.7.0']) {
    const relative = 'package/gui-experimental/opencode.d.ts'
    let declarations
    if (process.env.FOLDERS_SDK_ROOT) {
      declarations = path.join(process.env.FOLDERS_SDK_ROOT, 'rune-' + version, relative)
    } else {
      if (!process.env.npm_execpath) throw Error('Use npm run check:types')
      execFileSync(
        process.execPath,
        [process.env.npm_execpath, 'pack', '@opencode/plugin@' + version, '--ignore-scripts', '--silent'],
        { cwd: staging, stdio: 'inherit' },
      )
      execFileSync('tar', ['-xzf', 'opencode-plugin-' + version + '.tgz', relative], {
        cwd: staging,
        stdio: 'inherit',
      })
      declarations = path.join(staging, relative)
    }
    execFileSync(
      process.execPath,
      [
        'node_modules/typescript/bin/tsc',
        '--noEmit',
        '--allowJs',
        '--skipLibCheck',
        '--target',
        'ES2022',
        '--module',
        'preserve',
        '--moduleResolution',
        'bundler',
        '--lib',
        'ES2022',
        'src/rune.ts',
        declarations,
      ],
      { stdio: 'inherit' },
    )
    console.log('OpenCode GUI ' + version + ' passed')
  }
} finally {
  if (
    path.dirname(staging) === base &&
    path.basename(staging).startsWith('opencode-folders-types-') &&
    (await realpath(staging)) === staging
  )
    await rm(staging, { recursive: true, force: true })
}
