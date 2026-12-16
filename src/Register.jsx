import React, { useEffect, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  LockKeyhole,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { agentIssue, channelId } from '../shared/teams.js'
import { providerName } from '../shared/agents.js'

export const quickSteps = ['Microsoft', 'Registrering', 'Team & kanal', 'Start & test']
export function registrationStep(quick) {
  return quick.app ? 2 : quick.account ? 1 : 0
}

function Microsoft() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path fill="#f35123" d="M0 0h9.5v9.5H0Z" />
      <path fill="#80b817" d="M10.5 0H20v9.5h-9.5Z" />
      <path fill="#02a4ef" d="M0 10.5h9.5V20H0Z" />
      <path fill="#ffb904" d="M10.5 10.5H20V20h-9.5Z" />
    </svg>
  )
}
function Link({ href, children }) {
  return (
    <a target="_blank" rel="noreferrer" href={href}>
      {children}
      <ArrowUpRight size={15} />
    </a>
  )
}

export function Register({ state, call, update, agents, manual, complete, setBusy, busy, refresh }) {
  const { quick, secure } = state
  const { account, app, teams } = quick
  const step = registrationStep(quick)
  const [error, warn] = useState('')
  const [remember, save] = useState(false)
  const [team, chooseTeam] = useState('')
  const [channel, chooseChannel] = useState('')
  const [custom, paste] = useState('')
  const [manualChannel, showLink] = useState(false)
  const [consent, agree] = useState(false)
  const [ai, allow] = useState(false)
  const [id, choose] = useState(
    agents.some((a) => a.id === 'support' && a.teams)
      ? 'support'
      : agents.find((a) => a.teams)?.id || '',
  )
  const current = teams.find((t) => t.id === team) || teams[0]
  const selected = manualChannel
    ? channelId(custom)
    : current?.channels.find((c) => c.id === channel)?.id ||
      current?.channels.find((c) => c.id === current.selected)?.id ||
      current?.channels[0]?.id
  const agent = agents.find((a) => a.id === id)
  const problem = agentIssue(agent, false, ai, 1)
  const waiting = busy || state.busy
  const loggingIn = step === 0 && (busy || state.quick.phase === 'login')
  const label =
    step === 0 ? 'Logga in med Microsoft' : step === 1 ? 'Skapa Relay-bot' : 'Starta boten'
  useEffect(() => {
    if (busy || (!app && !state.busy)) return
    let alive = true
    const tick = setInterval(
      () =>
        call('status')
          .then((data) => {
            if (alive) update(data)
          })
          .catch(() => {
            if (alive) warn('Servern svarar inte.')
          }),
      2000,
    )
    return () => {
      alive = false
      clearInterval(tick)
    }
  }, [!!app, !!state.busy, busy])
  async function perform(action, data = {}) {
    if (waiting) return
    warn('')
    setBusy(
      {
        'quick-login': 'Slutför inloggningen i din webbläsare…',
        'quick-create': 'Skapar appen och ansluter till Microsoft…',
        'quick-discover': 'Kontrollerar anslutningen…',
        'quick-bind': 'Startar boten…',
      }[action] || 'Avslutar…',
    )
    try {
      const fresh = await call(action, data)
      update(fresh)
      if (action === 'stop') {
        save(false)
        allow(false)
        chooseTeam('')
        chooseChannel('')
        paste('')
        showLink(false)
      }
      if (fresh.active) complete()
      agree(false)
      await refresh()
    } catch (e) {
      warn(e.message)
      update(await call('status').catch(() => state))
    } finally {
      setBusy('')
    }
  }
  function submit(e) {
    e.preventDefault()
    if (!step) return perform('quick-login')
    if (step === 1 && consent)
      return perform('quick-create', { attempt: account.attempt, consent, remember })
    if (step === 2 && selected && !problem)
      return perform('quick-bind', {
        team: manualChannel ? '' : current?.id,
        channel: selected,
        agent: id,
        provider: agent.provider,
        ai,
      })
  }
  return (
    <form onSubmit={submit}>
      <section key={step}>
        {step === 0 && (
          <>
            <h3>Anslut ditt arbetskonto</h3>
            <p>
              Skapa en ny Teams-bot för lokala tester. Relay ordnar appregistreringen och ansluter via
              WebSocket. Du behöver ingen publik adress.
            </p>
            <div className="quickFlow">
              <div>
                <Microsoft />
                <div>
                  <b>Logga in hos Microsoft</b>
                  <small>Använd ditt arbets- eller skolkonto i webbläsaren.</small>
                </div>
              </div>
              <div>
                <ShieldCheck />
                <div>
                  <b>Godkänn registreringen</b>
                  <small>Du granskar kontot innan Relay skapar något.</small>
                </div>
              </div>
              <div>
                <ArrowRight />
                <div>
                  <b>Välj team och kanal</b>
                  <small>Lägg till appen i Teams och välj kanal här.</small>
                </div>
              </div>
            </div>
            <small>
              Microsofts Teams Developer CLI sköter inloggningen. IT kan behöva godkänna att verktyget
              hanterar appar i organisationen (Application.ReadWrite.All).
            </small>
            <button className="textBtn" disabled={!!waiting} type="button" onClick={manual}>
              Jag har redan en bot <ArrowRight size={16} />
            </button>
          </>
        )}
        {step === 1 && (
          <>
            <h3>Skapa boten i rätt organisation</h3>
            <div className="setupSummary">
              <strong>
                <Check size={18} />
                {account.username}
              </strong>
              <small>Organisation · {account.tenant}</small>
            </div>
            <p>
              Microsoft skapar en Entra-app för organisationen, en klienthemlighet och en
              Teams-hanterad bot med namnet Relay. Endast teamkanaler ingår. Inga meddelanden skickas
              vid registreringen.
            </p>
            <details>
              <summary>Vilka behörigheter behövs?</summary>
              <p>
                Teams Developer CLI behöver skriva appdefinitioner och använda Microsoft Graph med
                Application.ReadWrite.All för att skapa hemligheten. Din organisation kan kräva
                administratörens godkännande.
              </p>
            </details>
            <label className="setupChoice">
              <input
                required
                type="checkbox"
                checked={consent}
                onChange={(e) => agree(e.target.checked)}
              />
              Jag får skapa appen i den här organisationen.
            </label>
            {secure ? (
              <label className="setupChoice">
                <input type="checkbox" checked={remember} onChange={(e) => save(e.target.checked)} />
                Spara boten med datorns nyckelskydd och återanslut vid start.
              </label>
            ) : (
              <small>
                Nyckelskydd saknas. Boten finns kvar hos Microsoft när Relay stängs men den lokala
                anslutningen försvinner.
              </small>
            )}
          </>
        )}
        {step === 2 && (
          <>
            <h3>Välj team och kanal</h3>
            <p className="setupOk">Relay är registrerad i Microsoft.</p>
            <p>
              Öppna Teams, välj <b>Lägg till i ett team</b> och välj ditt team. Återvänd sedan hit för
              att välja kanal.
            </p>
            <div className="setupLinks">
              <Link
                href={
                  'https://teams.microsoft.com/l/app/' +
                  app.id +
                  '?installAppPackage=true&appTenantId=' +
                  app.tenant
                }
              >
                Lägg till i Teams
              </Link>
              <Link href={'https://dev.teams.microsoft.com/apps/' + app.id}>Developer Portal</Link>
            </div>
            {(!quick.ready || quick.issue) && (
              <>
                <p>{quick.issue || 'Väntar på Microsoft…'}</p>
                <button
                  type="button"
                  className="textBtn"
                  disabled={!!waiting}
                  onClick={() => perform('quick-discover')}
                >
                  <RefreshCw size={16} /> Anslut igen
                </button>
              </>
            )}
            {!current && !manualChannel && (
              <div className="setupSummary">
                <b>Väntar på ditt team</b>
                <small>
                  Om listan är tom efter installationen, välj @Relay i kanalen och skriv Hej. Det
                  första omnämnandet hjälper Relay att hitta teamet. Inget svar skickas innan du
                  startar boten.
                </small>
              </div>
            )}
            {!manualChannel && current && current.channels.length > 0 && (
              <div className="setupPair">
                <label>
                  Team
                  <select
                    value={current.id}
                    onChange={(e) => {
                      chooseTeam(e.target.value)
                      chooseChannel('')
                    }}
                  >
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Kanal
                  <select value={selected || ''} onChange={(e) => chooseChannel(e.target.value)}>
                    {current.channels.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {current && !current.channels.length && !manualChannel && (
              <p>
                Ingen standardkanal hittades. Omnämn @Relay i rätt kanal eller klistra in kanallänken.
              </p>
            )}
            {manualChannel && (
              <label>
                Kanallänk från Teams
                <input
                  required
                  value={custom}
                  placeholder="https://teams.microsoft.com/l/channel/…"
                  onChange={(e) => paste(e.target.value)}
                />
              </label>
            )}
            <button type="button" className="textBtn" onClick={() => showLink(!manualChannel)}>
              {manualChannel ? 'Visa kanallistan' : 'Klistra in en kanallänk i stället'}
            </button>
            {selected && (
              <>
                <label>
                  Agent som svarar
                  <select
                    value={id}
                    onChange={(e) => {
                      choose(e.target.value)
                      allow(false)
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
                {agent && agent.provider !== 'rules' && (
                  <label className="setupChoice">
                    <input type="checkbox" checked={ai} onChange={(e) => allow(e.target.checked)} />
                    Tillåt att frågor och verktygsdata skickas till {providerName(agent.provider)}.
                  </label>
                )}
                {problem && <p className="setupError">{problem}</p>}
              </>
            )}
            <small className="quickPrivacy">
              <LockKeyhole size={15} /> Bara du kan fråga. Alla i kanalen ser svaren.
            </small>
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
      <footer className="quickFooter">
        {loggingIn ? (
          <button type="button" onClick={() => call('quick-cancel').catch((e) => warn(e.message))}>
            Avbryt inloggning
          </button>
        ) : step === 0 ? (
          <small>Steg 1 av 4</small>
        ) : (
          <button
            type="button"
            disabled={!!waiting}
            onClick={() => {
              if (!app || confirm('Glöm anslutningen på datorn? Appen i Microsoft finns kvar.'))
                perform('stop')
            }}
          >
            {app ? 'Glöm anslutning' : 'Byt konto'}
          </button>
        )}
        <button
          className="primary"
          disabled={!!waiting || (step === 1 && !consent) || (step === 2 && (!selected || !!problem))}
        >
          {label}
          <ArrowRight size={16} />
        </button>
      </footer>
    </form>
  )
}
