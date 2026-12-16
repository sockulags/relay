import { execFile } from 'node:child_process'
import { tmpdir } from 'node:os'
import { providers } from '../shared/agents.js'
import { binary, environment, localModels } from './providers.js'

const commands = {
  codex: { login: ['login'], check: ['login', 'status'] },
  claude: { login: ['auth', 'login', '--claudeai'], check: ['auth', 'status', '--json'] },
  antigravity: { login: ['login'], check: ['login', '--status'] },
}

// Only run the installed vendor clients. Do not retain or return console output or links.
export async function account(id, login, env) {
  if (id === 'ollama') {
    const models = await localModels()
    return models.length
      ? { ok: true, message: 'Tillgänglig lokalt · ' + models.join(', ') }
      : { ok: false, message: 'Starta Ollama och välj en lokal modell.' }
  }
  const p = providers.find((p) => p.id === id && p.command)
  if (!p) return { ok: false, message: 'Välj en leverantör.' }
  const bin = await binary(p, env)
  if (!bin)
    return {
      ok: false,
      message: 'Programmet saknas. Installera leverantörens officiella klient och starta om Relay.',
    }
  const cliEnv = environment(env)
  if (login)
    for (const key of ['DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'XDG_CURRENT_DESKTOP'])
      if (env[key]) cliEnv[key] = env[key]
  const run = (args) =>
    new Promise((resolve) => {
      const child = execFile(
        bin,
        args,
        {
          cwd: tmpdir(),
          env: cliEnv,
          windowsHide: true,
          timeout: login ? 120000 : 10000,
          maxBuffer: 64000,
        },
        (error, stdout) => resolve({ ok: !error, stdout }),
      )
      child.stdin?.on('error', () => {})
      child.stdin?.end()
    })
  if (login && !(await run(commands[id].login)).ok)
    return { ok: false, message: 'Inloggningen slutfördes inte. Prova leverantörens egen klient.' }
  const result = await run(commands[id].check)
  if (result.ok && id === 'claude') {
    try {
      result.ok = JSON.parse(result.stdout).loggedIn === true
    } catch {
      result.ok = false
    }
  }
  return result.ok
    ? { ok: true, message: 'Klienten bekräftar inloggningen. Prova modellen med Testkör.' }
    : { ok: false, message: 'Inloggningen kunde inte bekräftas. Logga in och försök igen.' }
}
