import { fork } from 'node:child_process'
import { environment } from '../../server/providers.js'

// An isolated Teams Developer CLI process with an inherited private IPC pipe.
// No shell, terminal, extra listener, command-line credentials or output capture.
export function microsoftSession() {
  const env = environment(process.env)
  for (const key of [
    'DISPLAY',
    'WAYLAND_DISPLAY',
    'XAUTHORITY',
    'XDG_CURRENT_DESKTOP',
    'ComSpec',
    'COMSPEC',
    'ProgramFiles',
    'ProgramFiles(x86)',
  ])
    if (process.env[key]) env[key] = process.env[key]
  const child = fork(new URL('./worker.js', import.meta.url), [], {
    env: { ...env, ELECTRON_RUN_AS_NODE: '1' },
    execArgv: [],
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    windowsHide: true,
  })
  let closed = false,
    request
  const timer = setTimeout(close, 10 * 60000)
  function close() {
    if (closed) return
    closed = true
    clearTimeout(timer)
    child.kill()
    request?.reject(Error('Microsoft session ended'))
    request = null
  }
  child.once('error', close)
  child.once('exit', close)
  child.once('disconnect', close)
  child.on('message', (result) => {
    if (!request || closed) return close()
    const { resolve, reject } = request
    request = null
    if (result.error) {
      reject(Error(result.error))
      return close()
    }
    resolve(result)
  })
  function ask(action) {
    if (closed || request) return Promise.reject(Error('Session unavailable'))
    return new Promise((resolve, reject) => {
      request = { resolve, reject }
      child.send(action, (error) => {
        if (error) close()
      })
    })
  }
  return { login: () => ask('login'), create: () => ask('create'), probe: () => ask('probe'), close }
}
