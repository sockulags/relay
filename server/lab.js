import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { examples, incident } from '../shared/engine.js'
// Optional file-backed practice feed. Never combined with external connectors.
export function lab(dir) {
  const file = dir + '/incidenter.json'
  if (!existsSync(file)) writeFileSync(file, JSON.stringify(examples, null, 2))
  return async () => {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    if (!Array.isArray(data) || data.length > 500) throw Error('Ogiltiga testdata')
    return data.map(incident)
  }
}
