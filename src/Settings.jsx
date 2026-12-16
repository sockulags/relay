import React, { useEffect, useState } from 'react'
import { Save, X, Download, Upload, Trash, Plus } from 'lucide-react'
import { Badge, Teams, Now } from './icons'
import { ProviderSelect, ProviderStatus } from './AI'
import { defaultInstructions } from '../shared/agents.js'
import { starter, validate } from '../shared/engine'
export function Settings({ a, onSave, section, cancel, live, remove, onDirty }) {
  const [d, D] = useState(a)
  const [error, E] = useState('')
  function set(k, v) {
    onDirty(true)
    D((old) => ({ ...old, [k]: v }))
    E('')
  }
  const check = (key, label) => (
    <label className="check">
      <input type="checkbox" checked={d[key]} onChange={(e) => set(key, e.target.checked)} />
      {label}
    </label>
  )
  useEffect(() => {
    const el = document.getElementById(section)
    if (el) {
      el.scrollIntoView({ block: 'nearest' })
      if (section === 'name') el.focus()
    }
  }, [section])
  return (
    <form
      className="settings"
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          await onSave(validate(d))
        } catch (err) {
          E(err.message)
        }
      }}
    >
      <div className="page">
        {live && (
          <div className="notice">
            Den här konfigurationen används av den anslutna servern. Sparade ändringar påverkar
            bevakningen.
          </div>
        )}
        <h2>Agent</h2>
        <label>
          Namn
          <input
            id="name"
            required
            maxLength={32}
            value={d.name}
            onChange={(e) => set('name', e.target.value)}
          />
        </label>
        <div className="glyphs">
          {['radio', 'rocket', 'support'].map((icon, i) => (
            <button
              type="button"
              className={d.icon === icon ? 'chosen' : ''}
              aria-label={['Radar', 'Raket', 'Headset'][i]}
              onClick={() => set('icon', icon)}
              key={icon}
            >
              <Badge icon={icon} />
            </button>
          ))}
        </div>
        <label>
          Beskrivning
          <textarea
            value={d.description}
            rows={2}
            maxLength="180"
            onChange={(e) => set('description', e.target.value)}
          />
        </label>
        <p>Beskrivningen visas i flödet. Under AI och verktyg väljer du hur agenten svarar.</p>
        <h2 id="source">Händelser</h2>
        {check(
          'teams',
          <>
            <Teams width={24} />
            Omnämnande i Teams
          </>,
        )}
        {d.teams && (
          <label>
            Nyckelord i meddelandet
            <input
              value={d.keyword}
              maxLength="80"
              onChange={(e) => set('keyword', e.target.value)}
              placeholder="Alla omnämnanden"
            />
          </label>
        )}
        {check(
          'snow',
          <>
            <Now />
            Bevaka ServiceNow
          </>,
        )}
        {d.snow && (
          <>
            <div className="inline">
              <label>
                Intervall
                <select value={d.every} onChange={(e) => set('every', Number(e.target.value))}>
                  {[1, 5, 10, 15, 30, 60].map((n) => (
                    <option key={n} value={n}>
                      {n} min
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Prioritet
                <select value={d.priority} onChange={(e) => set('priority', Number(e.target.value))}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n === 1 ? 'Bara P1' : 'P1–P' + n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Tilldelad grupp
              <input
                value={d.group}
                maxLength="90"
                placeholder="Alla grupper"
                onChange={(e) => set('group', e.target.value)}
              />
            </label>
            <p>
              Första kontrollen sparar ett utgångsläge. Nya och ändrade ärenden visas därefter i
              körningsloggen.
            </p>
          </>
        )}
        <h2 id="action">Åtgärder</h2>
        {d.teams && check('reply', 'Svara i samma Teams-tråd')}
        {d.snow && check('notify', 'Avisera Teams-kanalen vid ändringar')}
        {d.provider === 'rules' ? (
          <>
            {' '}
            <label>
              Svarsmall
              <textarea
                value={d.template}
                rows="4"
                maxLength="800"
                onChange={(e) => set('template', e.target.value)}
                placeholder="Tomt ger ett standardsvar med antalet incidenter."
              />
            </label>
            <p>
              Infoga ett fält i slutet av mallen. Upp till fem matchande incidenter bifogas
              automatiskt.
            </p>
            <div className="tags">
              {['agent', 'fråga', 'antal', 'källa', 'id', 'rubrik', 'grupp', 'prioritet'].map((k) => (
                <button
                  type="button"
                  key={k}
                  onClick={() => set('template', d.template + '{' + k + '}')}
                >
                  {'{' + k + '}'}
                </button>
              ))}
            </div>
          </>
        ) : (
          <p>Modellen skriver svaren enligt instruktionerna under AI och verktyg.</p>
        )}
        <p>
          Agent-id för servern · <code>{d.id}</code>
        </p>
        {remove && (
          <button type="button" className="danger" onClick={remove}>
            <Trash size={16} />
            Ta bort agent
          </button>
        )}
      </div>
      <footer>
        {error && <p role="alert">{error}</p>}
        <button type="button" onClick={cancel}>
          Avbryt
        </button>
        <button className="primary">
          <Save size={17} />
          Spara ändringar
        </button>
      </footer>
    </form>
  )
}
export function Overlay({ title, children, close }) {
  useEffect(() => {
    const f = (e) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [close])
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section role="dialog" aria-modal="true" aria-label={title} className="modal">
        <header>
          <h2>{title}</h2>
          <button aria-label="Stäng" onClick={close}>
            <X size={21} />
          </button>
        </header>
        {children}
      </section>
    </div>
  )
}
export function NewAgent({ create }) {
  const [provider, selectProvider] = useState('rules')
  const [name, N] = useState(''),
    [mode, M] = useState('both'),
    [error, E] = useState('')
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        const data = {
          ...starter,
          provider,
          instructions: provider === 'rules' ? '' : defaultInstructions,
          name,
          id: crypto.randomUUID(),
          teams: mode !== 'snow',
          snow: mode !== 'teams',
          active: false,
          description: '',
          template: mode === 'teams' ? 'Hej! Du skrev ”{fråga}”.' : '',
        }
        try {
          await create(validate(data))
        } catch (err) {
          E(err.message)
        }
      }}
    >
      <label>
        Agentnamn
        <input
          autoFocus
          placeholder="Till exempel Nattjouren"
          required
          maxLength="32"
          value={name}
          onChange={(e) => N(e.target.value)}
        />
      </label>
      <label>
        Börja med
        <select value={mode} onChange={(e) => M(e.target.value)}>
          <option value="both">Teams och ServiceNow</option>
          <option value="teams">Svar vid omnämnande i Teams</option>
          <option value="snow">Bevakning av ServiceNow</option>
        </select>
      </label>
      <ProviderSelect value={provider} change={selectProvider} />
      <p>Agenten skapas pausad. Ställ in reglerna och slå sedan på agenten för att testa.</p>
      {error && <p role="alert">{error}</p>}
      <button className="primary">
        <Plus size={18} />
        Skapa agent
      </button>
    </form>
  )
}
export function Connections({ connections, agents, load, server, openSetup }) {
  const [error, E] = useState('')
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(agents, null, 2)], { type: 'application/json' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = 'relay-agenter.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
  return (
    <>
      {connections.practice && (
        <div className="notice">
          Övningsläge · varje minut motsvarar två sekunder. Teams och ServiceNow är simulerade.
          Modeller körs på riktigt när du väljer AI.
        </div>
      )}
      <p>
        {server
          ? 'Agentinställningar sparas på din server. Testpanelen använder alltid simulerade data.'
          : 'Den privata sandlådan kör regler i webbläsaren. Agentinställningar sparas på den här enheten. För kontinuerlig drift behöver du serverpaketet.'}
      </p>
      <div className="connection">
        <Teams width={30} />
        <b>Microsoft Teams</b>
        <span>{connections.teams ? 'Bot startad' : 'Simulerad'}</span>
      </div>
      <button className="openGuide" onClick={openSetup}>
        {connections.teams ? 'Hantera Teams-bot' : 'Anslut Microsoft Teams'} →
      </button>
      <p>
        Servern tar emot @omnämnanden från tillåtna användare i en vald kanal och kan svara i tråden.
        Kanallarm är {connections.alerts ? 'aktiverade' : 'avstängda'}.
      </p>
      <div className="connection">
        <Now />
        <b>ServiceNow</b>
        <span>{connections.snow ? 'Konfigurerad' : 'Simulerad'}</span>
      </div>
      <p>
        Endast läsning av aktiva incidenter.{' '}
        {connections.lastPoll
          ? 'Senast läst ' + new Date(connections.lastPoll).toLocaleString('sv-SE')
          : ''}{' '}
        {connections.lastError}
      </p>
      <ProviderStatus connections={connections} server={server} />
      <h3>Flytta dina agenter</h3>
      <p>
        Exporten innehåller instruktioner, egna uppslagstabeller och mallar. Hantera filen som privat.
      </p>
      <div className="tools">
        <button onClick={download}>
          <Download size={17} />
          Exportera
        </button>
        <label className="import">
          <Upload size={17} />
          Importera
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const f = e.target.files[0]
              e.target.value = ''
              if (!f) return
              try {
                if (f.size > 2000000) throw Error('Filen är för stor.')
                await load(JSON.parse(await f.text()))
              } catch (err) {
                E(err instanceof SyntaxError ? 'Välj en JSON-fil från Relay.' : err.message)
              }
            }}
          />
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  )
}
