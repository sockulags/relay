import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  Cpu,
  Database,
  Download,
  Eye,
  EyeOff,
  X,
  LoaderCircle,
  Radio,
  ShieldCheck,
} from 'lucide-react'
import { Teams } from './icons'
import { audience, agentIssue, channelId } from '../shared/teams.js'
import { providers, providerName } from '../shared/agents.js'
import './setup.css'
import { Register, quickSteps, registrationStep } from './Register'

const steps = [
  'Microsoft',
  'Kanal & agent',
  'Teams-app',
  'Start & test',
  'AI-leverantörer',
  'Bakgrundsdrift',
]
const install = {
  codex: 'https://developers.openai.com/codex/cli/',
  claude: 'https://code.claude.com/docs/en/setup',
  antigravity: 'https://antigravity.google/docs/cli/',
  ollama: 'https://ollama.com/download',
}
const icons = [Cpu, Database]
const links = 'https://github.com/sockulags/relay/actions/workflows/build.yml'
function Link({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
      <ArrowUpRight size={16} />
    </a>
  )
}
async function call(action, data = {}) {
  const res = await fetch('./api/setup/' + action, {
    method: 'POST',
    headers: { 'X-Relay': 'studio', 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!res.ok) throw Error((await res.json()).error || 'Anslutningen misslyckades.')
  if (action !== 'package') return res.json()
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = 'Relay-Teams.zip'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
const initial = {
  client: '',
  secret: '',
  tenant: '',
  users: '',
  channel: '',
  agent: 'support',
  transport: 'socket',
  ai: false,
  developer: '',
  web: '',
  privacy: '',
  terms: '',
  key: '',
  remember: false,
}
const statusText = {
  ready: 'WebSocket ansluten',
  disconnected: 'Anslutningen bröts',
  connecting: 'Återansluter',
  stopped: 'Stoppad',
  listening: 'HTTPS via lokal botport',
}
function Field({ label, value, onChange, secret = false, ...props }) {
  const [visible, set] = useState(false)
  return (
    <label className="setupField">
      {label}
      <input
        required
        autoComplete="off"
        type={secret && !visible ? 'password' : 'text'}
        {...props}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {secret && (
        <button
          type="button"
          className="reveal"
          aria-label={visible ? 'Dölj hemlighet' : 'Visa hemlighet'}
          onClick={() => set(!visible)}
        >
          {visible ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      )}
    </label>
  )
}
function Choice({ checked, onChange, children, disabled }) {
  return (
    <label className="setupChoice">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      {children}
    </label>
  )
}

export default function Setup({ connections, agents, close, refresh, start }) {
  const ref = useRef(null)
  const [d, set] = useState({
    ...initial,
    agent: agents.find((a) => a.id === 'support')?.id || agents.find((a) => a.teams)?.id || '',
  })
  const [state, update] = useState(connections.setup || { locked: true })
  const { active, event, desktop, saved } = state
  const locked = state.locked
  const [index, go] = useState(start ?? (active || saved || locked ? 3 : 0))
  const [manual, setManual] = useState(false)
  const quick = state.quick && !locked && !active && !saved && !manual
  const autoStep = quick ? registrationStep(state.quick) : 0
  const autoForm = quick && index < 4
  const [furthest, reach] = useState(0)
  const [busy, wait] = useState('')
  const [error, warn] = useState('')
  const [accounts, show] = useState({})
  const [done, mark] = useState(false)
  const [bg, change] = useState(desktop?.background || false)
  const [auto, launch] = useState(desktop?.autostart || false)
  const [stored, ack] = useState(false)
  const section = useRef(null)
  const agent = agents.find((a) => a.id === (active?.agent || d.agent))
  const first = quick ? autoStep : active || saved || locked ? 3 : furthest
  const back = index > 3 ? first : index - 1
  const waiting = busy || state.busy
  const goto = (i) => {
    warn('')
    go(i)
    section.current?.scrollTo(0, 0)
  }
  const next = (i) => {
    reach(Math.max(i, furthest))
    goto(i)
  }
  const field = (key, label, props) => (
    <Field
      key={key}
      label={label}
      value={d[key]}
      onChange={(v) => {
        const identity = ['client', 'secret', 'tenant'].includes(key)
        set({ ...d, [key]: v, ...(identity ? { key: '' } : {}) })
        if (identity) reach(0)
        if (index === 1) reach(1)
        if (index === 2 || identity) mark(false)
        warn('')
      }}
      {...props}
    />
  )
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    if (index !== 3 || !connections.setup) return
    let cancelled = false
    const t = setInterval(
      () =>
        call('status')
          .then((data) => {
            if (!cancelled) update(data)
          })
          .catch(() => {
            if (!cancelled) warn('Servern svarar inte.')
          }),
      2200,
    )
    return () => {
      clearInterval(t)
      cancelled = true
    }
  }, [index, !!connections.setup])
  async function run(label, fn) {
    if (waiting) return
    warn('')
    wait(label)
    try {
      await fn()
    } catch (e) {
      if (e.message?.includes('steg 1')) {
        set((prev) => ({ ...prev, key: '', secret: '' }))
        reach(0)
        goto(0)
      }
      warn(e.message || 'Försök igen.')
    } finally {
      wait('')
    }
  }
  async function submit(e) {
    e.preventDefault()
    if (index === 0) {
      if (d.key) return next(1)
      return run('Verifierar hos Microsoft…', async () => {
        const { key } = await call('verify', { client: d.client, secret: d.secret, tenant: d.tenant })
        set({ ...d, secret: '', key })
        next(1)
      })
    }
    if (index === 1) {
      try {
        const { channel, users } = audience(d.channel, d.users)
        const issue = agentIssue(agent, connections.snow, d.ai, users.length)
        if (issue) throw Error(issue)
        set({ ...d, channel, users: users.join(', ') })
        next(2)
      } catch (e) {
        warn(e.message)
      }
    }
    if (index === 2)
      return run('Skapar paket…', async () => {
        await call('package', {
          key: d.key,
          developer: d.developer,
          web: d.web,
          privacy: d.privacy,
          terms: d.terms,
        })
        mark(true)
        next(3)
      })
    if (index === 3)
      return run('Startar boten…', async () => {
        const out = await call('start', {
          key: d.key,
          channel: d.channel,
          users: d.users,
          agent: d.agent,
          ai: d.ai,
          provider: agent.provider,
          transport: d.transport,
          remember: d.remember,
        })
        update(out)
        set(initial)
        reach(0)
        await refresh()
      })
    if (index === 5)
      return run('Sparar…', async () => {
        const out = await call('desktop', { background: bg, autostart: auto && bg })
        update(out)
        change(out.desktop.background)
        launch(out.desktop.autostart)
        ack(true)
        await refresh()
      })
  }
  const action = [
    'Verifiera och fortsätt',
    'Fortsätt',
    'Hämta Teams-app',
    'Starta boten',
    null,
    'Spara inställningar',
  ][index]
  const showSubmit =
    index === 5 ? !!desktop && !connections.practice : index < 4 && !(active || locked || saved)
  const closeSetup = () => {
    if (!busy || index === 4) close()
  }
  const pick = (id, login) =>
    run(login ? 'Slutför inloggningen i webbläsaren…' : 'Kontrollerar…', async () => {
      const result = await call('account', { provider: id, login })
      show((prev) => ({ ...prev, [id]: result }))
      await refresh()
    })
  return (
    <dialog
      ref={ref}
      className="setupDialog"
      aria-labelledby="setupTitle"
      onCancel={(e) => {
        e.preventDefault()
        closeSetup()
      }}
    >
      <header>
        <Teams width={39} />
        <h2 id="setupTitle">Anslut Microsoft Teams</h2>
        <button disabled={!!busy && index !== 4} onClick={closeSetup} aria-label="Stäng guiden">
          <X size={23} />
        </button>
      </header>
      <div className="setupBody">
        <aside aria-label="Installation">
          {steps.map((original, i) => {
            const title = quick && i < 4 ? quickSteps[i] : original
            const Icon = icons[i - 4]
            const disabled =
              i < 4 && (quick ? i !== autoStep : active || saved || locked ? i !== 3 : i > furthest)
            return (
              <button
                key={title}
                aria-current={(autoForm ? autoStep : index) === i ? 'step' : undefined}
                disabled={disabled || !!waiting}
                onClick={() => goto(i)}
              >
                {Icon ? (
                  <Icon size={20} />
                ) : (
                  <span>{i < first && !locked ? <Check size={16} /> : i + 1}</span>
                )}
                {title}
              </button>
            )
          })}
        </aside>
        {autoForm ? (
          <Register
            state={state}
            call={call}
            update={update}
            agents={agents}
            manual={() => {
              setManual(true)
              goto(0)
            }}
            complete={() => goto(3)}
            setBusy={wait}
            busy={busy}
            refresh={refresh}
          />
        ) : (
          <form onSubmit={submit}>
            <section ref={section}>
              {index === 0 && (
                <>
                  <h3>Verifiera din bot</h3>
                  {state.quick && (
                    <button
                      type="button"
                      className="textBtn"
                      onClick={() => {
                        setManual(false)
                        set(initial)
                        reach(0)
                      }}
                    >
                      Skapa en ny bot automatiskt
                    </button>
                  )}
                  <p>
                    Använd en app för en enda organisation i Microsoft Entra.
                    <br />
                    <Link href="https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/CreateApplicationBlade/quickStartType~/null">
                      Skapa appregistrering
                    </Link>
                  </p>
                  <details>
                    <summary>Var hittar jag uppgifterna?</summary>
                    <p>
                      Kalla appen Relay. I Översikt finns Program-ID och Katalog-ID. Välj Certifikat
                      och hemligheter → Ny klienthemlighet och kopiera värdet direkt. Du kan behöva
                      hjälp av din administratör.
                    </p>
                  </details>
                  {field('client', 'Klient-ID', { maxLength: 36 })}
                  {field('secret', 'Klienthemlighet', {
                    secret: true,
                    required: !d.key,
                    placeholder: d.key ? 'Verifierad · lämna tom för att behålla' : '',
                    maxLength: 1024,
                  })}
                  {field('tenant', 'Organisations-ID', { maxLength: 36 })}
                  <small>
                    Relay testar appens inloggning hos Microsoft. Hemligheten hålls i minnet tills du
                    väljer att spara den.
                  </small>
                </>
              )}
              {index === 1 && (
                <>
                  <h3>Vem ska få svar?</h3>
                  <p>
                    Välj Kopiera länk till kanal i Teams. Börja gärna med en testkanal och ditt eget
                    konto.
                  </p>
                  {field('channel', 'Kanallänk eller kanal-ID', {
                    placeholder: 'https://teams.microsoft.com/l/channel/…',
                  })}
                  {channelId(d.channel) && (
                    <small className="setupOk">Kanal-ID · {channelId(d.channel)}</small>
                  )}
                  {field('users', 'Tillåtna användare', {
                    placeholder: 'Objekt-ID från Entra, separerade med komma',
                  })}
                  <Link href="https://entra.microsoft.com/#view/Microsoft_AAD_UsersAndTenants/UserManagementMenuBlade/~/AllUsers">
                    Hitta mitt objekt-ID
                  </Link>
                  <label>
                    Agent som svarar
                    <select
                      value={d.agent}
                      onChange={(e) => {
                        set({ ...d, agent: e.target.value, ai: false })
                        reach(1)
                        warn('')
                      }}
                    >
                      {agents
                        .filter((a) => a.teams)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} · {providerName(a.provider)}
                          </option>
                        ))}
                    </select>
                  </label>
                  {agent?.provider !== 'rules' && (
                    <>
                      <Choice
                        checked={d.ai}
                        onChange={(ai) => {
                          set({ ...d, ai })
                          reach(1)
                        }}
                      >
                        Tillåt att agenten skickar frågor och verktygsresultat till{' '}
                        {providerName(agent?.provider)} i bakgrunden.
                      </Choice>
                      <small>
                        Använd bara godkända data och ditt eget abonnemang. Du kan kontrollera
                        inloggningen under AI-leverantörer.
                      </small>
                    </>
                  )}
                  <label>
                    Anslutning
                    <select
                      value={d.transport}
                      onChange={(e) => {
                        set({ ...d, transport: e.target.value })
                        reach(1)
                      }}
                    >
                      <option value="socket">WebSocket · lokalt test</option>
                      <option value="https">HTTPS · egen adress</option>
                    </select>
                  </label>
                  <small>
                    {d.transport === 'socket'
                      ? 'Experimentellt för nya botar med stöd för Socket Mode. Ingen publik port behövs.'
                      : 'Din organisation behöver dirigera HTTPS POST /api/messages till botport 3978. Exponera aldrig administrationsporten.'}
                  </small>
                </>
              )}
              {index === 2 && (
                <>
                  <h3>Skapa Teams-appen</h3>
                  <p>
                    Skapa en bot för en enda organisation med samma klient-ID och aktivera kanalen
                    Microsoft Teams.{' '}
                    {d.transport === 'socket'
                      ? 'Använd en ny bot med stöd för Socket Mode.'
                      : 'Ange din publika HTTPS-adress följd av /api/messages som Messaging endpoint.'}
                  </p>
                  <div className="setupLinks">
                    <Link href="https://dev.teams.microsoft.com/tools/bot-management">
                      Hantera botar
                    </Link>
                    <Link href="https://portal.azure.com/#create/Microsoft.AzureBot">Azure Bot</Link>
                  </div>
                  <p>Ange uppgifter som får visas i Teams. Klienthemligheten följer aldrig med.</p>
                  {field('developer', 'Utvecklare eller organisation', { maxLength: 32 })}
                  {field('web', 'Webbplats', { type: 'url', placeholder: 'https://…' })}
                  <div className="setupPair">
                    {field('privacy', 'Integritetspolicy', { type: 'url', placeholder: 'https://…' })}
                    {field('terms', 'Användarvillkor', { type: 'url', placeholder: 'https://…' })}
                  </div>
                  <button type="button" className="textBtn" onClick={() => next(3)}>
                    Jag har redan ett Teams-paket <ArrowRight size={15} />
                  </button>
                </>
              )}
              {index === 3 && (
                <>
                  {locked && !connections.teams ? (
                    <>
                      <h3>Starta den lokala appen</h3>
                      <p>
                        {connections.setup && !connections.practice
                          ? 'Den här servern styrs av miljövariabler. Använd en separat lokal installation för guiden.'
                          : 'Webbdemon och övningsläget använder simulerade Teams-meddelanden. Hämta skrivbordsappen från den senaste gröna körningen och öppna Teams-bot där.'}
                      </p>
                      <Link href={links}>Hämta Relay på GitHub</Link>
                    </>
                  ) : (
                    <>
                      <h3>
                        {active || locked
                          ? 'Botens status'
                          : saved
                            ? 'Sparad anslutning'
                            : 'Starta och prova'}
                      </h3>
                      {!active && !locked && !saved && (
                        <>
                          <p>
                            {done
                              ? 'Öppna Teams och välj Appar → Hantera dina appar → Ladda upp en app. Välj Relay-Teams.zip och lägg till den i teamet.'
                              : 'Lägg till din Teams-app i teamet innan du testar.'}
                          </p>
                          <Link href="https://teams.microsoft.com/">Öppna Teams</Link>
                          <div className="setupSummary">
                            <strong>
                              {agent?.name} · {d.transport === 'socket' ? 'WebSocket' : 'HTTPS'}
                            </strong>
                            <small>{d.channel}</small>
                            <small>Alla som kan läsa kanalen ser svaren.</small>
                          </div>
                          {state.secure ? (
                            <Choice
                              checked={d.remember}
                              onChange={(remember) => set({ ...d, remember })}
                            >
                              Kom ihåg boten med datorns nyckelskydd och återanslut när Relay startar.
                            </Choice>
                          ) : (
                            <small>
                              Utan datorns nyckelskydd gäller anslutningen tills Relay avslutas.
                            </small>
                          )}
                        </>
                      )}
                      {active && (
                        <div className="setupSummary">
                          <strong>
                            <Radio size={18} />
                            {statusText[active.status] || 'Kontrollerar anslutning'}
                          </strong>
                          <small>
                            {agent?.name} ·{' '}
                            {saved ? 'Återansluter vid start' : 'Endast denna session'}
                          </small>
                          {active.issue && <small className="setupError">{active.issue}</small>}
                        </div>
                      )}
                      {(active || locked || saved) && (
                        <>
                          <h4>Senaste händelse</h4>
                          <p
                            role="status"
                            className={
                              event?.kind === 'sent'
                                ? 'setupOk'
                                : event?.kind === 'error'
                                  ? 'setupError'
                                  : ''
                            }
                          >
                            {event
                              ? new Date(event.time).toLocaleTimeString('sv-SE') +
                                ' · ' +
                                event.message
                              : 'Inget meddelande än. Ett första svar bekräftar hela kopplingen.'}
                          </p>
                        </>
                      )}
                      {!saved || active ? (
                        <>
                          <h4>Prova i kanalen</h4>
                          <p>
                            Välj Relay i omnämnandemenyn och skriv{' '}
                            <b>@Relay {agent?.keyword || 'Hej!'}</b> i den valda kanalen. Du kan följa
                            svaret här.
                          </p>
                        </>
                      ) : (
                        <button
                          className="primary"
                          type="button"
                          disabled={!!waiting}
                          onClick={() =>
                            run('Ansluter…', async () => {
                              update(await call('retry'))
                              await refresh()
                            })
                          }
                        >
                          Försök igen
                        </button>
                      )}
                      <details>
                        <summary>Inget svar?</summary>
                        <p>
                          Kontrollera att appen är installerad i rätt team och att du använder en
                          kanal. Privatchattar stöds inte. Kontrollera även användarens objekt-ID,
                          botens registrering, anslutning och agentens nyckelord. Fler detaljer finns
                          i Körningar.
                        </p>
                      </details>
                      {(active || saved) && (
                        <button
                          type="button"
                          disabled={!!waiting}
                          className="textBtn disconnect"
                          onClick={() =>
                            run('Kopplar från…', async () => {
                              if (
                                !confirm(
                                  'Stoppa boten och ta bort eventuell sparad anslutning från datorn?',
                                )
                              )
                                return
                              update(await call('stop'))
                              set(initial)
                              mark(false)
                              reach(0)
                              goto(0)
                              await refresh()
                            })
                          }
                        >
                          Koppla från och glöm boten
                        </button>
                      )}
                    </>
                  )}
                </>
              )}
              {index === 4 && (
                <>
                  <h3>AI-leverantörer</h3>
                  <p>
                    Regelsvar fungerar direkt. För AI väljer du svarsmotor under AI och verktyg på din
                    agent. Logga in med leverantörens installerade klient.
                  </p>
                  {providers.slice(1).map((p) => {
                    const info = connections.providers?.find((s) => s.id === p.id)
                    return (
                      <div className="accountRow" key={p.id}>
                        <strong>{p.name}</strong>
                        <div>
                          {info?.installed && p.command ? (
                            <button
                              type="button"
                              disabled={!!waiting}
                              onClick={() => pick(p.id, true)}
                            >
                              Logga in
                            </button>
                          ) : (
                            <Link href={install[p.id]}>Hämta</Link>
                          )}
                          <button
                            type="button"
                            disabled={!!waiting || !connections.setup || connections.practice}
                            onClick={() => pick(p.id, false)}
                          >
                            Kontrollera
                          </button>
                        </div>
                        <small className={accounts[p.id]?.ok ? 'setupOk' : ''}>
                          {accounts[p.id]?.message ||
                            (info?.installed ? 'Hittad på datorn' : 'Kräver lokal installation')}
                        </small>
                      </div>
                    )
                  })}
                  <small>
                    En bekräftad inloggning säger inget om återstående kvot. Använd Testkör för att
                    prova ett modellsvar.
                  </small>
                </>
              )}
              {index === 5 && (
                <>
                  <h3>Bakgrundsdrift</h3>
                  {desktop ? (
                    <>
                      <p>
                        Relay kan fortsätta lyssna när du stänger fönstret. Öppna igen via ikonen i
                        menyraden eller meddelandefältet. Välj Avsluta Relay där för att stoppa allt.
                      </p>
                      <Choice
                        checked={bg}
                        onChange={(v) => {
                          change(v)
                          ack(false)
                        }}
                      >
                        Fortsätt köra när fönstret stängs
                      </Choice>
                      {desktop.canLaunch && (
                        <Choice
                          disabled={!bg}
                          checked={bg && auto}
                          onChange={(v) => {
                            launch(v)
                            ack(false)
                          }}
                        >
                          Starta Relay när jag loggar in
                        </Choice>
                      )}
                      <p>
                        Datorn behöver vara vaken. För automatisk återanslutning behöver du komma ihåg
                        boten i steg 4.
                      </p>
                      {stored && (
                        <div className="setupOk" role="status">
                          Inställningarna är sparade.
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <p>
                        Den lokala servern fortsätter när du stänger fliken. För att styra
                        bakgrundsdrift från Relay behöver du skrivbordsappen.
                      </p>
                      <Link href={links}>Hämta Relay på GitHub</Link>
                    </>
                  )}
                </>
              )}
            </section>
            {(waiting || error) && (
              <div className="setupFeedback" role={error ? 'alert' : 'status'}>
                {error || (
                  <>
                    <LoaderCircle size={16} />
                    {busy || 'Ansluter…'}
                  </>
                )}
              </div>
            )}
            <footer>
              {index === 0 ? (
                <small>Steg 1 av 4</small>
              ) : (
                <button
                  type="button"
                  disabled={!!waiting}
                  onClick={() =>
                    index === 3 && (active || saved || locked) ? closeSetup() : goto(back)
                  }
                >
                  <ChevronLeft size={17} />
                  {index === 3 && (active || saved || locked) ? 'Stäng' : 'Tillbaka'}
                </button>
              )}
              {showSubmit ? (
                <button disabled={!!waiting} className="primary" type="submit">
                  {index === 2 && <Download size={17} />}
                  {index === 0 && d.key ? 'Fortsätt' : action}
                  {index < 2 && <ArrowRight size={17} />}
                </button>
              ) : index === 3 && active ? (
                <button type="button" className="primary" onClick={() => goto(5)}>
                  Bakgrundsdrift
                </button>
              ) : (
                index === 4 && <ShieldCheck size={20} />
              )}
            </footer>
          </form>
        )}
      </div>
    </dialog>
  )
}
