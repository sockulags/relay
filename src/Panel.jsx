import React, { useState, useRef, useEffect } from 'react'
import { X, ChevronDown, RotateCcw, SquareTerminal, ArrowUp, Play } from 'lucide-react'
import { Badge, Teams, Now } from './icons'
import { providerName } from '../shared/agents.js'
import { LoaderCircle } from 'lucide-react'
import { defaultQuestion } from '../shared/engine'
export function Result({ run }) {
  return (
    <>
      <div className={'response ' + run.state}>
        {run.action === 'log' && <small className="log">Endast logg</small>}
        {run.state === 'ignored' && <small className="log">Ignorerad</small>}
        {run.message}
        {run.items.map((i) => (
          <div className="issue" key={i.id}>
            <div>
              <strong className={'p' + i.priority}>P{i.priority}</strong>
              {i.id}
            </div>
            <b>{i.title}</b>
            <span>Tilldelad: {i.group}</span>
          </div>
        ))}
      </div>
      <details>
        <summary>
          <ChevronDown size={16} />
          Visa körning ›
        </summary>
        <ol>
          {run.trace.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      </details>
    </>
  )
}
export function HistoryView({ list }) {
  return (
    <section className="page">
      <h2>Historik</h2>
      {!list.length && <p>Inga körningar ännu. Välj Testkör för att prova agenten.</p>}
      {list.map((r) => (
        <details className="run" key={r.id}>
          <summary>
            <ChevronDown size={18} />
            <div>
              <b>
                {r.name} · {r.type === 'snow' ? 'ServiceNow' : 'Teams'}
              </b>
              <span>{r.input || 'Omnämnande'}</span>
            </div>
            <div>
              <small>
                {r.mode === 'test' ? 'Test' : 'Server'} · {new Date(r.time).toLocaleString('sv-SE')}
              </small>
              <strong className={r.state}>
                {{ ok: 'Klar', error: 'Fel', ignored: 'Ignorerad' }[r.state]}
              </strong>
            </div>
          </summary>
          <Result run={r} />
        </details>
      ))}
    </section>
  )
}
export default function Panel({
  a,
  history,
  testing,
  server,
  run,
  reset,
  onClose,
  source,
  setSource,
  pool,
}) {
  const [value, V] = useState('')
  const [issue, I] = useState({
    id: 'INC001045',
    priority: 1,
    title: 'Betalningar stoppade',
    group: 'Driftteamet',
  })
  const scroller = useRef()
  const chats = history
    .filter((r) => r.type === source)
    .slice(0, 16)
    .reverse()
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [history[0]?.id, source])
  const set = (k, v) => I((i) => ({ ...i, [k]: v }))
  function send(e) {
    e.preventDefault()
    if (testing) return
    if (source === 'teams') {
      const text =
        value.trim().replace(new RegExp('^@' + a.name.replaceAll('.', '\\.') + '\\s*', 'i'), '') ||
        defaultQuestion
      run({ type: 'teams', text })
      V('')
    } else run({ type: 'snow', item: issue })
  }
  return (
    <aside className="panel">
      <div className="panelTop">
        <SquareTerminal size={24} />
        <b>Testpanel</b>
        <button title="Återställ testdata och rensa testchatten" onClick={reset}>
          <RotateCcw size={19} />
        </button>
        <button className="smallScreen" title="Stäng testpanel" onClick={onClose}>
          <X size={21} />
        </button>
      </div>
      <div className="seg">
        <button
          aria-label="Teams"
          className={source === 'teams' ? 'on' : ''}
          onClick={() => setSource('teams')}
        >
          <Teams width={25} />
          Teams
        </button>
        <button
          aria-label="ServiceNow"
          className={source === 'snow' ? 'on' : ''}
          onClick={() => setSource('snow')}
        >
          <Now />
          ServiceNow
        </button>
      </div>
      <div className="scroll" ref={scroller}>
        {!chats.length && (
          <p className="hint">
            {source === 'teams'
              ? 'Skriv en fråga eller tryck på pilen för att prova en exempelfråga.'
              : 'Skapa eller ändra en testincident och kontrollera hur agenten reagerar.'}
          </p>
        )}
        {chats.map((r) => (
          <div key={r.id} className="turn">
            <div className="bubble">
              {source === 'teams' ? (
                <>
                  <span>@{r.name}</span>{' '}
                </>
              ) : null}
              {r.input}
            </div>
            <div className="by">
              <div className="mark">
                <Badge icon={a.icon} size={21} />
              </div>
              <b>{r.name}</b>
            </div>
            <Result run={r} />
          </div>
        ))}
      </div>
      {testing ? (
        <div className="aiStatus" role="status">
          <LoaderCircle size={16} />
          Modellen arbetar…<button onClick={() => testing.ctrl.abort()}>Avbryt</button>
        </div>
      ) : (
        a.provider !== 'rules' && (
          <div className="aiStatus">
            {server
              ? a.active
                ? providerName(a.provider) +
                  (a.provider !== 'ollama' ? ' · skickar testdata via CLI' : '')
                : 'Pausad · slå på agenten före test'
              : 'Webbdemo · AI körs på din dator i serverversionen'}
          </div>
        )
      )}
      <form onSubmit={send} className={'composer ' + source}>
        {source === 'teams' ? (
          <div className="entry">
            <input
              aria-label="Skriv till agenten"
              value={value}
              onChange={(e) => V(e.target.value)}
              maxLength={1200}
              placeholder="Skriv till agenten…"
            />
            <button disabled={!!testing} className="primary" aria-label="Skicka testmeddelande">
              <ArrowUp size={21} strokeWidth="2.6" />
            </button>
          </div>
        ) : (
          <>
            <div className="inline">
              <label>
                Incident
                <input
                  required
                  list="issues"
                  aria-label="Incidentnummer"
                  pattern="INC[0-9]{3,15}"
                  value={issue.id}
                  onChange={(e) => {
                    const v = e.target.value.toUpperCase()
                    I(pool.find((i) => i.id === v) || { ...issue, id: v })
                  }}
                />
              </label>
              <datalist id="issues">
                {pool.map((i) => (
                  <option key={i.id} value={i.id} />
                ))}
              </datalist>
              <label>
                Prioritet
                <select
                  value={issue.priority}
                  onChange={(e) => set('priority', Number(e.target.value))}
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option value={n} key={n}>
                      P{n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <input
              required
              value={issue.title}
              aria-label="Rubrik"
              placeholder="Rubrik"
              maxLength="160"
              onChange={(e) => set('title', e.target.value)}
            />
            <input
              value={issue.group}
              aria-label="Tilldelad grupp"
              placeholder="Tilldelad grupp"
              maxLength="90"
              onChange={(e) => set('group', e.target.value)}
            />
            <button disabled={!!testing} className="primary">
              <Play size={16} />
              Testa incident
            </button>
          </>
        )}
        <small>
          {source === 'teams'
            ? 'Simulerad Teams-konversation'
            : 'Endast testdata · inga externa anrop'}
        </small>
      </form>
    </aside>
  )
}
