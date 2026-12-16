import { createServer } from 'node:net'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import { environment } from '../../server/providers.js'

// Only the vendor's interactive CLI can launch its own browser sign-in. Keep the
// terminal private and discard all output. Results travel over a one-use local
// connection, never stdout, argv, a .env file, or the renderer.
export async function microsoftSession() {
  const { default: pty } = await import('@lydell/node-pty')
  const nonce = randomBytes(32).toString('hex')
  let child,
    pipe,
    closed = false,
    request
  const server = createServer((socket) => {
    socket.on('error', () => socket.destroy())
    socket.setTimeout(3000, () => socket.destroy())
    const lines = createInterface({ input: socket })
    lines.on('line', (line) => {
      if (!pipe) {
        if (closed || line !== nonce) return socket.destroy()
        pipe = socket
        socket.setTimeout(0)
        server.close()
        if (request) socket.write(request.action + '\n')
        return
      }
      if (socket !== pipe || !request) return socket.destroy()
      try {
        const result = JSON.parse(line)
        if (result.error) {
          const { reject } = request
          request = null
          reject(Error(result.error))
          return close()
        }
        const { resolve } = request
        request = null
        resolve(result)
      } catch {
        close()
      }
    })
    socket.once('close', () => {
      if (pipe === socket) close()
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const timer = setTimeout(close, 10 * 60000)
  function close() {
    if (closed) return
    closed = true
    clearTimeout(timer)
    server.close()
    pipe?.destroy()
    child?.kill()
    request?.reject(Error('Microsoft session ended'))
    request = null
  }
  try {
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
    child = pty.spawn(process.execPath, [fileURLToPath(new URL('./worker.js', import.meta.url))], {
      env: {
        ...env,
        ELECTRON_RUN_AS_NODE: '1',
        RELAY_PIPE_KEY: nonce,
        RELAY_PIPE_PORT: String(server.address().port),
      },
      cwd: fileURLToPath(new URL('.', import.meta.url)),
      name: 'xterm',
      cols: 96,
      rows: 24,
    })
    child.onData(() => {})
    child.onExit(close)
  } catch (e) {
    close()
    throw e
  }
  function ask(action) {
    if (closed || request) return Promise.reject(Error('Session unavailable'))
    return new Promise((resolve, reject) => {
      request = { action, resolve, reject }
      if (pipe) pipe.write(action + '\n')
    })
  }
  return { login: () => ask('login'), create: () => ask('create'), probe: () => ask('probe'), close }
}
