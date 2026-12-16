import React, { useState } from 'react'
import { Save, Plus, Trash2, Search, Plug, BookOpen, Terminal, Cloud, HardDrive } from 'lucide-react'
import { providers, defaultInstructions, lookup, sampleTool, demoMcp } from '../shared/agents.js'
import { validate } from '../shared/engine.js'

export function ProviderSelect({ value, change }) {
  return (
    <label>
      Svarsmotor
      <select aria-label="Svarsmotor" value={value} onChange={(e) => change(e.target.value)}>
        {providers.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  )
}
function LookupEditor({ tool, change, remove }) {
  const [key, K] = useState(''),
    [value, V] = useState('')
  function update(k, v) {
    change({ ...tool, [k]: v })
    V('')
  }
  return (
    <div className="lookup">
      <div className="toolTitle">
        <BookOpen size={18} />
        <b>Uppslagstabell</b>
        <button type="button" aria-label="Ta bort verktyg" onClick={remove}>
          <Trash2 size={17} />
        </button>
      </div>
      <label>
        Verktygsnamn
        <input
          required
          maxLength={40}
          value={tool.name}
          onChange={(e) => update('name', e.target.value)}
        />
      </label>
      <label>
        När ska agenten använda verktyget?
        <input
          required
          value={tool.description}
          maxLength={260}
          onChange={(e) => update('description', e.target.value)}
        />
      </label>
      <label>
        En nyckel och ett värde per rad
        <textarea
          className="rows"
          value={tool.rows}
          rows={3}
          maxLength={3200}
          required
          onChange={(e) => update('rows', e.target.value)}
        />
      </label>
      <div className="tryTool">
        <input
          aria-label="Testnyckel"
          value={key}
          placeholder={tool.rows.split('=')[0].trim().slice(0, 30) || 'Nyckel'}
          onChange={(e) => {
            K(e.target.value)
            V('')
          }}
        />
        <button
          type="button"
          onClick={() => {
            try {
              V(lookup(tool, key || tool.rows.split('=')[0]))
            } catch (e) {
              V(e.message)
            }
          }}
        >
          <Search size={16} />
          Slå upp
        </button>
      </div>
      {value && <output>{value}</output>}
    </div>
  )
}
export function AISettings({ openAccounts, a, connections, server, onSave, cancel, onDirty }) {
  const [d, D] = useState(a),
    [error, E] = useState('')
  const set = (fields) => {
    D((old) => ({ ...old, ...fields }))
    E('')
    onDirty(true)
  }
  const source = providers.find((p) => p.id === d.provider)
  const installed = connections.providers?.find((p) => p.id === d.provider)
  const available = server ? (connections.mcp || []).flatMap((s) => s.tools) : [demoMcp]
  const missing = d.mcp.filter((n) => !available.some((t) => t.name === n))
  const local = d.provider === 'ollama',
    rules = d.provider === 'rules'
  return (
    <form
      className="settings aiForm"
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
        <h2>AI och verktyg</h2>
        <ProviderSelect
          value={d.provider}
          change={(provider) =>
            set({ provider, model: '', instructions: d.instructions || defaultInstructions })
          }
        />
        {rules ? (
          <p>
            Agenten använder regler och svarsmallar. Välj en modell för att ge den instruktioner och
            verktyg.
          </p>
        ) : (
          <>
            <div className="providerInfo">
              <div>
                {local ? <HardDrive size={19} /> : <Cloud size={19} />}
                <b>{local ? 'På din dator' : 'Via din CLI-inloggning'}</b>
                <span>{!server ? 'Webbdemo' : installed?.installed ? 'Hittad' : 'Saknas'}</span>
              </div>
              <p>
                {!server
                  ? 'Här kan du redigera och exportera agenten. Kör AI och MCP på din dator med Relay-servern.'
                  : local
                    ? 'Använder Ollama på datorn där Relay körs.'
                    : 'Testkörning skickar instruktioner, indata och valda verktygsresultat till leverantören. Abonnemangets villkor och kvot gäller.'}
              </p>
              {server && !connections.practice ? (
                <button className="openGuide" type="button" onClick={openAccounts}>
                  Hantera AI-inloggning →
                </button>
              ) : (
                <code>{source.login}</code>
              )}
            </div>
            <label>
              Modell <span className="optional">valfritt</span>
              <input
                value={d.model}
                onChange={(e) => set({ model: e.target.value })}
                list="models"
                maxLength="91"
                placeholder={local ? 'qwen3:1.7b' : 'Standardmodell från ' + source.command}
              />
              <datalist id="models">
                {installed?.models?.map((m) => (
                  <option value={m} key={m} />
                ))}
              </datalist>
            </label>
            <label>
              Instruktioner
              <textarea
                rows="5"
                maxLength="4000"
                required
                value={d.instructions}
                placeholder={defaultInstructions}
                onChange={(e) => set({ instructions: e.target.value })}
              />
            </label>
            <p>
              Reglerna filtrerar händelser innan modellen anropas.{' '}
              {connections.background?.includes(a.id)
                ? 'Bakgrundskörning med AI är tillåten på servern.'
                : 'För AI i bakgrunden behöver servern tillåta agentens id i RELAY_AI_IDS.'}
            </p>
          </>
        )}
        <h3>Egna verktyg</h3>
        <p>
          Låt agenten slå upp kontaktvägar, systemägare eller rutiner. Använd inga hemligheter.
          Tabellerna följer med vid export.
        </p>
        {d.tools.map((tool, index) => (
          <LookupEditor
            key={index}
            tool={tool}
            change={(value) => set({ tools: d.tools.map((t, i) => (index === i ? value : t)) })}
            remove={() => set({ tools: d.tools.filter((_, i) => index !== i) })}
          />
        ))}
        {d.tools.length < 5 && (
          <button
            type="button"
            className="secondary"
            onClick={() => {
              const name = ['kontakt', 'rutin', 'system', 'jour', 'grupp', 'lista'].find(
                (n) => !d.tools.some((t) => t.name === n),
              )
              set({ tools: [...d.tools, { ...sampleTool, name }] })
            }}
          >
            <Plus size={17} />
            Lägg till verktyg
          </button>
        )}
        <h3>MCP-servrar</h3>
        <p>
          Välj vilka läsverktyg agenten får använda. Fler servrar läggs till i serverns
          konfigurationsfil.
        </p>
        {[
          ...available,
          ...missing.map((name) => ({
            name,
            description: 'Saknas på den här servern. Avmarkera för att ta bort.',
          })),
        ].map((t) => (
          <label key={t.name} className="check">
            <input
              type="checkbox"
              checked={d.mcp.includes(t.name)}
              onChange={(e) =>
                set({
                  mcp: e.target.checked ? [...d.mcp, t.name] : d.mcp.filter((n) => n !== t.name),
                })
              }
            />
            <span>
              <b>{t.name}</b>
              <small>
                {t.description}
                {server && !t.test && !missing.includes(t.name)
                  ? ' · Ej tillåten i testpanelen.'
                  : ''}
              </small>
            </span>
          </label>
        ))}
        {connections.mcp
          ?.filter((s) => !s.online)
          .map((s) => (
            <p key={s.id}>{s.id} kunde inte nås vid serverstart.</p>
          ))}
        <p>
          Agent-id · <code>{d.id}</code>
        </p>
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

export function ProviderStatus({ connections, server }) {
  return (
    <>
      <h3>Modeller och verktyg</h3>
      <p>
        {server
          ? 'Öppna Teams-bot → AI-leverantörer för att ansluta och kontrollera inloggningen. Använd Testkör för att prova ett modellsvar.'
          : 'Webbdemon kan spara AI-inställningar och prova uppslagstabeller. Importera agenten i Relay på datorn för att köra modellen och MCP.'}
      </p>
      {providers.slice(1).map((p) => {
        const status = connections.providers?.find((s) => s.id === p.id)
        return (
          <div className="providerRow" key={p.id}>
            <Terminal size={17} />
            <div>
              <b>{p.name}</b>
              <code>{p.login}</code>
            </div>
            {server && <span>{status?.installed ? 'Hittad' : 'Saknas'}</span>}
          </div>
        )
      })}
      {connections.mcp?.map((s) => (
        <div key={s.id} className="providerRow">
          <Plug size={18} />
          <b>MCP · {s.id}</b>
          <span>{s.online ? s.tools.length + ' verktyg' : 'Otillgänglig'}</span>
        </div>
      ))}
    </>
  )
}
