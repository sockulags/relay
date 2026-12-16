import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter/index.css'
import {
  Plus,
  History,
  Plug,
  FlaskConical,
  ChevronDown,
  Check,
  Play,
  Network,
  SlidersHorizontal,
  Clock,
  Menu,
  X,
  Server,
} from 'lucide-react'
import Setup from './Setup'
import { Badge, Teams } from './icons'
import { Settings, NewAgent, Overlay, Connections } from './Settings'
import Flow from './Flow'
import Panel, { HistoryView } from './Panel'
import { seeds, normalizeAll, examples, defaultQuestion, simulate } from '../shared/engine.js'
import './app.css'
import './ai.css'
import { AISettings } from './AI'
import { BrainCircuit } from 'lucide-react'

const server = import.meta.env.MODE !== 'sandbox'
const localKey = 'relay-agents-v1'
async function api(data) {
  const res = await fetch('./api/workspace', {
    method: data ? 'PUT' : 'GET',
    headers: { 'X-Relay': 'studio', 'Content-Type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined,
  })
  const doc = await res.json()
  if (!res.ok) throw Error(doc.error || 'Servern svarar inte.')
  return doc
}
async function load() {
  if (server) return api()
  const saved = localStorage.getItem(localKey)
  return {
    agents: saved ? normalizeAll(JSON.parse(saved)) : seeds,
    connections: { allowed: [] },
    runs: [],
  }
}
function aStarter(start) {
  const a = start.agents[0]
  return a.provider === 'rules' && a.id === 'incidentvakt' && a.teams
    ? [simulate(a, { type: 'teams', text: defaultQuestion }, examples)]
    : []
}
function App({ start }) {
  const [doc, update] = useState(start)
  const [id, choose] = useState(doc.agents[0].id),
    [tab, T] = useState('Flöde'),
    [field, F] = useState('name')
  const [modal, M] = useState(''),
    [drawer, D] = useState(false),
    [mobile, P] = useState(false),
    [notice, N] = useState('')
  const [history, H] = useState(() => aStarter(start))
  const [source, S] = useState(start.agents[0].teams ? 'teams' : 'snow'),
    [cases, C] = useState({})
  const { agents, connections } = doc
  const a = agents.find((x) => x.id === id) || agents[0]
  const pool = cases[a.id] || examples
  const live = connections.allowed.includes(a.id)
  const [pending, B] = useState(false),
    [dirty, Q] = useState(false)
  const testHistory = history.filter((r) => r.agent === a.id)
  const runs = [...history, ...doc.runs].sort((a, b) => b.time - a.time)
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => N(''), 4200)
      return () => clearTimeout(t)
    }
  }, [notice])
  useEffect(() => {
    if (!server) return
    const t = setInterval(async () => {
      try {
        const data = await api()
        update((d) => ({ ...d, runs: data.runs, connections: data.connections }))
      } catch {
        N('Kan inte nå den lokala servern.')
      }
    }, 8000)
    return () => clearInterval(t)
  }, [])
  const edit = (k) => {
    F(k)
    T('Inställningar')
    P(false)
  }
  const leave = () => !dirty || confirm('Kasta osparade ändringar?')
  function select(agent) {
    if (!leave()) return
    choose(agent.id)
    D(false)
    P(false)
    S(agent.teams ? 'teams' : 'snow')
    Q(false)
    T('Flöde')
  }
  async function save(next) {
    if (pending) throw Error('Sparar redan.')
    const list = normalizeAll(next)
    B(true)
    try {
      if (server) {
        const data = await api({ agents: list, revision: doc.revision })
        update((x) => ({ ...x, ...data }))
      } else {
        localStorage.setItem(localKey, JSON.stringify(list))
        update((x) => ({ ...x, agents: list }))
      }
    } finally {
      B(false)
    }
  }
  async function replace(agent) {
    await save(agents.map((x) => (x.id === agent.id ? agent : x)))
  }
  const [testing, setTesting] = useState(null)
  async function test(event) {
    if (testing) return
    try {
      const entry = simulate(a, event, pool)
      if (
        event.type === 'snow' &&
        entry.state === 'ok' &&
        testHistory.some((r) => r.type === 'snow' && r.items[0]?.id === event.item.id) &&
        pool.some((i) => ['id', 'title', 'priority', 'group'].every((k) => i[k] === event.item[k]))
      ) {
        Object.assign(entry, {
          state: 'ignored',
          message: 'Oförändrad incident. Ingen ny avisering.',
          action: 'none',
          items: [],
          trace: ['ServiceNow · incident läst', 'Oförändrad sedan föregående kontroll'],
        })
      }
      if (a.provider !== 'rules' && entry.state === 'ok') {
        if (!server) {
          Object.assign(entry, {
            state: 'ignored',
            action: 'none',
            message:
              'Webbdemon kör ingen modell. Exportera agenten under Anslutningar och importera den på din lokala Relay-server.',
            trace: [
              ...entry.trace.slice(0, -2),
              'Reglerna matchar. Modellen och verktygen har inte körts.',
            ],
          })
        } else {
          const ctrl = new AbortController()
          setTesting({ ctrl, id: a.id })
          try {
            const res = await fetch('./api/test', {
              method: 'POST',
              headers: { 'X-Relay': 'studio', 'Content-Type': 'application/json' },
              signal: ctrl.signal,
              body: JSON.stringify({ id: a.id, revision: doc.revision, event, pool }),
            })
            const out = await res.json()
            if (!res.ok) throw Error(out.error || 'Servern svarar inte.')
            Object.assign(entry, out)
          } catch (e) {
            if (ctrl.signal.aborted) {
              N('Testet avbröts.')
              return
            }
            throw e
          } finally {
            setTesting(null)
          }
        }
      }
      if (event.type === 'snow')
        C((v) => ({
          ...v,
          [a.id]: [event.item, ...pool.filter((i) => i.id !== event.item.id)].slice(0, 100),
        }))
      H((list) => [entry, ...list].slice(0, 160))
    } catch (err) {
      N(err.message)
    }
  }
  function testNow() {
    if (dirty) {
      N('Spara ändringarna före testkörningen.')
      return
    }
    if (window.matchMedia('(max-width:770px)').matches) P(true)
    if (source === 'snow')
      test({
        type: 'snow',
        item:
          pool.find((i) => (!a.group || a.group === i.group) && i.priority <= a.priority) || pool[0],
      })
    else
      test({
        type: 'teams',
        text: a.keyword || (a.snow && a.priority === 1 ? defaultQuestion : 'Vad är status?'),
      })
  }
  async function refresh() {
    if (!server) return
    const data = await api()
    update((prev) => ({ ...prev, runs: data.runs, connections: data.connections }))
  }
  function dialog(name) {
    D(false)
    M(name)
  }
  return (
    <div className="app">
      {drawer && <div className="shade" onClick={() => D(false)} />}
      <nav className={drawer ? 'show' : ''}>
        <div className="brand">
          <img src="./relay.svg" alt="" />
          Relay
          <button className="smallScreen" onClick={() => D(false)} aria-label="Stäng meny">
            <X />
          </button>
        </div>
        <button
          className="new"
          onClick={() => {
            if (leave()) {
              Q(false)
              T('Flöde')
              dialog('Ny agent')
            }
          }}
        >
          <Plus size={19} />
          Ny agent
        </button>
        <h3>Mina agenter</h3>
        <div className="agents">
          {agents.map((x) => (
            <button key={x.id} onClick={() => select(x)} className={x.id === a.id ? 'active' : ''}>
              <Badge icon={x.icon} size={22} />
              <span>{x.name}</span>
              <i className={x.active ? 'green' : ''} />
            </button>
          ))}
        </div>
        <div className="links">
          <button onClick={() => dialog('Teams-bot')}>
            <Teams width={21} />
            Teams-bot
          </button>
          <button onClick={() => dialog('Körningar')}>
            <History />
            Körningar
          </button>
          <button onClick={() => dialog('Anslutningar')}>
            <Plug />
            Anslutningar
          </button>
        </div>
        <div className="bottom">
          <button onClick={() => dialog('Anslutningar')}>
            {server ? <Server /> : <FlaskConical />}
            {connections.practice ? 'Övningsläge' : server ? 'Lokal server' : 'Sandlåda'}
          </button>
          <button className="person" onClick={() => dialog('Personlig arbetsyta')}>
            <i>LU</i>
            <div>
              <b>Lucas</b>
              <small>Personlig arbetsyta</small>
            </div>
            <ChevronDown size={16} />
          </button>
        </div>
      </nav>
      <main>
        <header className="head">
          <button className="smallScreen" aria-label="Meny" onClick={() => D(true)}>
            <Menu />
          </button>
          <div className="badge">
            <Badge icon={a.icon} size={33} />
          </div>
          <h1 title={a.name}>{a.name}</h1>
          <div className={'state ' + (a.active ? 'green' : '')}>
            <i className={a.active ? 'green' : ''} />
            {a.active ? 'Aktiv' : 'Pausad'}
          </div>
          <button
            role="switch"
            aria-label="Agent aktiv"
            aria-checked={a.active}
            disabled={pending || dirty}
            onClick={async () => {
              try {
                await replace({ ...a, active: !a.active })
                N(
                  a.active
                    ? 'Agenten är pausad.'
                    : live
                      ? 'Agenten är aktiv på servern.'
                      : 'Agenten är aktiv i testmiljön.',
                )
              } catch (err) {
                N(err.message)
              }
            }}
          >
            <span />
          </button>
          <div className="right">
            <span className="saved">
              {!dirty && <Check size={18} />} {dirty ? 'Osparad' : pending ? 'Sparar…' : 'Sparad'}
            </span>
            <button className="primary" disabled={!!testing} onClick={testNow}>
              <Play size={20} />
              Testkör
            </button>
          </div>
        </header>
        <div className="tabs">
          {[
            ['Flöde', Network],
            ['Inställningar', SlidersHorizontal],
            ['AI och verktyg', BrainCircuit],
            ['Historik', Clock],
          ].map(([t, G]) => (
            <button
              key={t}
              onClick={() => {
                if (t !== tab && leave()) {
                  T(t)
                  Q(false)
                  F('')
                }
              }}
              className={tab === t ? 'current' : ''}
            >
              <G size={19} />
              {t}
            </button>
          ))}
        </div>
        <div className="work">
          {tab === 'Flöde' ? (
            <Flow key={a.id} a={a} edit={edit} />
          ) : tab === 'AI och verktyg' ? (
            <AISettings
              openAccounts={() => dialog('AI-leverantörer')}
              key={a.id}
              a={a}
              connections={connections}
              server={server}
              onDirty={Q}
              onSave={async (next) => {
                await replace(next)
                Q(false)
                T('Flöde')
                N('Inställningarna har sparats.')
              }}
              cancel={() => {
                T('Flöde')
                Q(false)
              }}
            />
          ) : tab === 'Historik' ? (
            <HistoryView list={runs.filter((r) => r.agent === a.id)} />
          ) : (
            <Settings
              key={a.id}
              onDirty={Q}
              a={a}
              section={field}
              live={live}
              onSave={async (next) => {
                await replace(next)
                Q(false)
                T('Flöde')
                S(next.teams ? 'teams' : 'snow')
                N('Inställningarna har sparats.')
              }}
              cancel={() => {
                T('Flöde')
                Q(false)
              }}
              remove={
                agents.length > 1 && !live
                  ? async () => {
                      if (confirm('Ta bort ' + a.name + ' från arbetsytan?')) {
                        try {
                          const rest = agents.filter((x) => x.id !== a.id)
                          await save(rest)
                          choose(rest[0].id)
                          T('Flöde')
                          Q(false)
                          S(rest[0].teams ? 'teams' : 'snow')
                        } catch (err) {
                          N(err.message)
                        }
                      }
                    }
                  : null
              }
            />
          )}
          <div className={'panelWrap ' + (mobile ? 'show' : '')}>
            <Panel
              key={a.id}
              a={a}
              history={testHistory}
              testing={testing}
              server={server}
              run={(event) => (dirty ? N('Spara ändringarna först.') : test(event))}
              pool={pool}
              source={source}
              setSource={S}
              onClose={() => P(false)}
              reset={() => {
                C((c) => ({ ...c, [a.id]: examples }))
                H((r) => r.filter((x) => x.agent !== a.id))
                N('Agentens testdata återställda.')
              }}
            />
          </div>
        </div>
      </main>
      {['Teams-bot', 'AI-leverantörer'].includes(modal) ? (
        <Setup
          start={modal === 'AI-leverantörer' ? 4 : undefined}
          agents={agents}
          connections={connections}
          close={() => M('')}
          refresh={refresh}
        />
      ) : (
        modal && (
          <Overlay title={modal} close={() => M('')}>
            {modal === 'Ny agent' ? (
              <NewAgent
                create={async (next) => {
                  await save([...agents, next])
                  choose(next.id)
                  if (next.provider === 'rules') edit('name')
                  else T('AI och verktyg')
                  M('')
                  S(next.teams ? 'teams' : 'snow')
                }}
              />
            ) : modal === 'Körningar' ? (
              <HistoryView list={runs} />
            ) : (
              <Connections
                openSetup={() => dialog('Teams-bot')}
                agents={agents}
                connections={connections}
                server={server}
                load={async (data) => {
                  if (dirty) throw Error('Spara aktuella ändringar först.')
                  const list = normalizeAll(data)
                  if (server && connections.allowed.length)
                    throw Error('Stäng av livekopplingar före import.')
                  if (
                    !confirm(
                      'Ersätt dina nuvarande agenter med ' + list.length + ' importerade agenter?',
                    )
                  )
                    return
                  await save(list)
                  H([])
                  C({})
                  M('')
                  select(list[0])
                }}
              />
            )}
          </Overlay>
        )
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </div>
  )
}
const root = createRoot(document.querySelector('#root'))
load()
  .then((start) => root.render(<App start={start} />))
  .catch(() =>
    root.render(
      <section className="page">
        <h2>Arbetsytan kunde inte öppnas.</h2>
        <p>Kontrollera att lokal lagring är tillåten och att servern är tillgänglig.</p>
        <button className="primary" onClick={() => location.reload()}>
          Försök igen
        </button>
      </section>,
    ),
  )
