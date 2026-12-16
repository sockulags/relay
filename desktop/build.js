import { packager } from '@electron/packager'
import { cpSync, writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
const stage = resolve('desktop-stage')
const platform = process.argv[2] || process.platform
const arch = process.argv[3] || process.arch
rmSync(stage, { recursive: true, force: true })
mkdirSync(stage)
for (const name of [
  'dist',
  'server',
  'shared',
  'mcp',
  'teams',
  'package-lock.json',
  'desktop/main.js',
])
  cpSync(name, join(stage, name), { recursive: true })
const manifest = JSON.parse(readFileSync('package.json'))
manifest.main = 'desktop/main.js'
manifest.productName = 'Relay'
writeFileSync(join(stage, 'package.json'), JSON.stringify(manifest))
execFileSync(
  process.execPath,
  [process.env.npm_execpath, 'ci', '--omit=dev', '--ignore-scripts', '--no-fund', '--no-audit'],
  { cwd: stage, stdio: 'inherit' },
)
const paths = await packager({
  dir: stage,
  out: 'out/desktop',
  appBundleId: 'dev.sockulags.relay',
  name: 'Relay',
  electronVersion: '44.13.1',
  overwrite: true,
  platform,
  arch,
  prune: false,
  asar: false,
  ...(process.env.RELAY_ELECTRON_ZIPS ? { electronZipDir: process.env.RELAY_ELECTRON_ZIPS } : {}),
})
console.log(paths)
