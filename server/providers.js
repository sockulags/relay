import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, access } from 'node:fs/promises'
import { constants } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, delimiter, isAbsolute } from 'node:path'
import { providers } from '../shared/agents.js'

export class PublicError extends Error {}
const commands = providers.filter((p) => p.command)
const cliEnv = [
  'HOME',
  'USER',
  'LOGNAME',
  'LANG',
  'LC_ALL',
  'PATH',
  'PATHEXT',
  'SystemRoot',
  'SYSTEMROOT',
  'WINDIR',
  'LOCALAPPDATA',
  'APPDATA',
  'USERPROFILE',
  'TMPDIR',
  'TEMP',
  'TMP',
  'XDG_CONFIG_HOME',
  'XDG_RUNTIME_DIR',
  'DBUS_SESSION_BUS_ADDRESS',
  'HTTPS_PROXY',
  'HTTP_PROXY',
  'NO_PROXY',
  'https_proxy',
  'http_proxy',
  'no_proxy',
  'SSL_CERT_FILE',
  'NODE_EXTRA_CA_CERTS',
  'CODEX_HOME',
  'CLAUDE_CONFIG_DIR',
]
export function environment(env) {
  return {
    ...Object.fromEntries(cliEnv.filter((k) => env[k]).map((k) => [k, env[k]])),
    NO_COLOR: '1',
    CLAUDE_CODE_SKIP_PROMPT_HISTORY: '1',
  }
}
export async function binary(p, env) {
  const override = env['RELAY_' + p.id.toUpperCase() + '_BIN']
  const candidates = override
    ? [override]
    : (env.PATH || '')
        .split(delimiter)
        .filter(isAbsolute)
        .map((folder) => join(folder, p.command + (process.platform === 'win32' ? '.exe' : '')))
  for (const path of candidates) {
    if (!isAbsolute(path)) continue
    try {
      await access(path, constants.X_OK)
      return path
    } catch {}
  }
}
export function invocation(provider, model, prompt, dir) {
  const pin = model ? ['--model', model] : []
  if (provider === 'codex') {
    const file = join(dir, 'answer.txt')
    return {
      args: [
        '--ask-for-approval',
        'never',
        'exec',
        '--ignore-user-config',
        '--sandbox',
        'read-only',
        '--skip-git-repo-check',
        '--ephemeral',
        '--disable',
        'shell_tool',
        '--disable',
        'unified_exec',
        '--disable',
        'apps',
        '--disable',
        'hooks',
        '--disable',
        'multi_agent',
        '-c',
        'web_search="disabled"',
        '--color',
        'never',
        ...pin,
        '--output-last-message',
        file,
        '-',
      ],
      input: prompt,
      result: () => readFile(file, 'utf8'),
    }
  }
  if (provider === 'claude')
    return {
      args: [
        '--print',
        '--safe-mode',
        '--restricted',
        '--tools',
        '',
        '--strict-mcp-config',
        '--no-session-persistence',
        '--permission-mode',
        'dontAsk',
        '--output-format',
        'json',
        ...pin,
      ],
      input: prompt,
      result: (stdout) => {
        const out = JSON.parse(stdout)
        if (out.is_error || out.type !== 'result') throw Error()
        return out.result
      },
    }
  if (provider === 'antigravity') {
    const deny = [
      'command(*)',
      'read_file(*)',
      'write_file(*)',
      'read_url(*)',
      'execute_url(*)',
      'mcp(*)',
      'mcp(*/*)',
    ]
    return {
      args: [
        '--sandbox',
        '--mode',
        'plan',
        '--disable-slash-commands',
        '--settings',
        JSON.stringify({ permissions: { deny } }),
        '--input-format',
        'stream-json',
        '--output-format',
        'stream-json',
        '--print-timeout',
        '90s',
        ...pin,
      ],
      input: JSON.stringify({ event: 'user', message: { content: prompt } }) + '\n',
      result: (stdout) => {
        const end = stdout
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line))
          .find((x) => x.event === 'result')?.result
        if (end?.status !== 'SUCCESS') throw Error()
        return end.response
      },
    }
  }
  throw new PublicError('Okänd leverantör.')
}
// Do not reuse the environment of the worker. User prompts are only sent on stdin.
// The provider owns its login, credentials and quota. No shell is involved.
async function useCLI(bin, id, env, request) {
  const cwd = await mkdtemp(join(tmpdir(), 'relay-'))
  try {
    const call = invocation(id, request.model, request.prompt, cwd)
    const output = await new Promise((resolve, reject) => {
      request.signal.throwIfAborted()
      const child = spawn(bin, call.args, {
        cwd,
        env: environment(env),
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'ignore'],
        detached: process.platform !== 'win32',
      })
      let bytes = 0,
        stopped = false
      const chunks = []
      function stop() {
        stopped = true
        try {
          if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL')
          else child.kill('SIGKILL')
        } catch {
          child.kill()
        }
      }
      request.signal.addEventListener('abort', stop, { once: true })
      child.on('error', reject)
      child.stdout.on('data', (chunk) => {
        bytes += chunk.length
        if (bytes > 1024 * 1024) stop()
        else chunks.push(chunk)
      })
      child.once('close', (code) => {
        request.signal.removeEventListener('abort', stop)
        if (code !== 0 || stopped) reject(Error())
        else resolve(Buffer.concat(chunks).toString('utf8'))
      })
      child.stdin.on('error', () => {})
      child.stdin.end(call.input)
    })
    return await call.result(output)
  } finally {
    await rm(cwd, { force: true, recursive: true })
  }
}

const ollama = 'http://127.0.0.1:11434/api/'
export async function localModels() {
  try {
    const res = await fetch(ollama + 'tags', { signal: AbortSignal.timeout(1300), redirect: 'error' })
    if (res.ok)
      return (await res.json()).models
        .filter((m) => !m.remote_model && !m.remote_host && !/cloud/i.test(m.name))
        .map((m) => m.name)
  } catch {}
  return []
}
async function localComplete({ model, prompt, signal, requested }) {
  const tag = model || 'qwen3:1.7b'
  if (!(await localModels()).includes(tag))
    throw new PublicError('Starta Ollama och hämta modellen ' + tag + ' lokalt.')
  const format = requested
    ? {
        type: 'object',
        properties: {
          tool: { type: 'string', enum: [requested.name] },
          arguments: requested.parameters,
        },
        required: ['tool', 'arguments'],
        additionalProperties: false,
      }
    : undefined
  const res = await fetch(ollama + 'chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    redirect: 'error',
    body: JSON.stringify({
      model: tag,
      format,
      stream: false,
      think: false,
      messages: [{ role: 'user', content: prompt }],
      options: { temperature: 0, num_predict: 480, num_ctx: 8192 },
    }),
  })
  if (!res.ok) throw Error()
  return (await res.json()).message.content
}

// Provider interface: complete({ model, prompt, signal }) -> Promise<string>.
// Tool calls are interpreted and authorized by Relay after text generation.
export async function makeProviders(env) {
  const adapters = new Map()
  const status = []
  for (const p of commands) {
    const bin = await binary(p, env)
    status.push({ id: p.id, installed: !!bin })
    if (bin) adapters.set(p.id, { complete: (r) => useCLI(bin, p.id, env, r) })
  }
  const models = await localModels()
  status.push({ id: 'ollama', installed: models.length > 0, models })
  adapters.set('ollama', { complete: localComplete })
  return { status, adapters }
}
