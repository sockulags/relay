import { DatabaseSync } from 'node:sqlite'
import { normalizeAll, seeds } from '../shared/engine.js'

export function store(filename) {
  const db = new DatabaseSync(filename)
  db.exec(`PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS agents (id INTEGER PRIMARY KEY, rev INTEGER, body TEXT);
 CREATE TABLE IF NOT EXISTS runs (id INTEGER PRIMARY KEY, payload TEXT);
 CREATE TABLE IF NOT EXISTS seen (key TEXT PRIMARY KEY, ts INTEGER);
 CREATE TABLE IF NOT EXISTS baseline (agent TEXT PRIMARY KEY, payload TEXT);
 `)
  db.prepare('INSERT OR IGNORE INTO agents VALUES (1,1,?)').run(JSON.stringify(seeds))
  return {
    get() {
      const row = db.prepare('SELECT * FROM agents WHERE id=1').get()
      return { revision: row.rev, agents: normalizeAll(JSON.parse(row.body)) }
    },
    put(agents, rev) {
      const rows = normalizeAll(agents)
      if (
        !db
          .prepare('UPDATE agents SET body=?,rev=rev+1 WHERE id=1 AND rev=?')
          .run(JSON.stringify(rows), rev).changes
      )
        throw Error('En annan flik har sparat. Ladda om sidan.')
      return this.get()
    },
    baseline(id) {
      const row = db.prepare('SELECT payload FROM baseline WHERE agent=?').get(id)
      return row ? JSON.parse(row.payload) : null
    },
    checkpoint(id, payload) {
      db.prepare('INSERT OR REPLACE INTO baseline VALUES (?,?)').run(id, JSON.stringify(payload))
    },
    claim(key) {
      db.prepare('DELETE FROM seen WHERE ts<?').run(Date.now() - 7 * 86400000)
      return !!db.prepare('INSERT OR IGNORE INTO seen VALUES (?,?)').run(key, Date.now()).changes
    },
    record(run) {
      const data = { ...run, id: crypto.randomUUID(), time: Date.now(), mode: 'service' }
      db.prepare('INSERT INTO runs (payload) VALUES (?)').run(JSON.stringify(data))
      db.exec('DELETE FROM runs WHERE id <= (SELECT max(id) - 500 FROM runs)')
      return data
    },
    recent() {
      return db
        .prepare('SELECT payload FROM runs ORDER BY id DESC LIMIT 100')
        .all()
        .map((row) => JSON.parse(row.payload))
    },
    close() {
      db.close()
    },
  }
}
