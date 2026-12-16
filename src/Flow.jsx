import { providerName } from '../shared/agents.js'
import React, { useState, useRef, useLayoutEffect } from 'react'
import { Pencil, CornerUpLeft, Plus, Minus, Maximize, History, Send } from 'lucide-react'
import { Badge, Teams, Now } from './icons'
export default function Flow({ a, edit }) {
  const viewport = useRef()
  const [fit, setFit] = useState(1),
    [zoom, Z] = useState(1)
  const [offset, O] = useState({ x: 0, y: 0 })
  const pan = useRef()
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([e]) => {
      const { width: w, height: h } = e.contentRect
      setFit(Math.max(0.35, Math.min(1.1, (w - 30) / 626, (h - 105) / 540)))
    })
    observer.observe(viewport.current)
    return () => observer.disconnect()
  }, [])
  const single = !a.teams || !a.snow
  const Out = a.teams && a.reply ? CornerUpLeft : a.notify && a.snow ? Send : History
  return (
    <div
      ref={viewport}
      className="canvas"
      onPointerDown={(e) => {
        if (e.target.closest('button')) return
        pan.current = { x: e.clientX - offset.x, y: e.clientY - offset.y }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (pan.current) O({ x: e.clientX - pan.current.x, y: e.clientY - pan.current.y })
      }}
      onLostPointerCapture={() => (pan.current = null)}
    >
      <div
        className="diagram"
        style={{
          transform:
            'translate(-50%,-50%) translate(' +
            offset.x +
            'px,' +
            offset.y +
            'px) scale(' +
            fit * zoom +
            ')',
        }}
      >
        <svg className="wires" viewBox="0 0 626 540" fill="none" stroke="#969fb8" strokeWidth="1.8">
          {single ? (
            <path d="M313 90 V213" />
          ) : (
            <path d="M141 90 V110 Q141 142 175 142 H280 Q313 142 313 175 V213 M485 90 V110 Q485 142 451 142 H346 Q313 142 313 175" />
          )}
          <path d="M313 346 V451" />
        </svg>
        <div className={'sources ' + (single ? 'single' : '')}>
          {a.teams && (
            <button className="node" onClick={() => edit('source')}>
              <div className="visual">
                <Teams />
              </div>
              <div>
                <b>Microsoft Teams</b>
                <span>@omnämnande</span>
              </div>
              <i />
            </button>
          )}
          {a.snow && (
            <button className="node" onClick={() => edit('source')}>
              <div className="visual">
                <Now />
              </div>
              <div>
                <b>ServiceNow</b>
                <span>
                  Var{' '}
                  {a.every === 1
                    ? 'minut'
                    : a.every + ([5, 10, 15, 30, 60].includes(a.every) ? ':e minut' : ' min')}
                </span>
              </div>
              <i />
            </button>
          )}
        </div>
        <button onClick={() => edit('name')} className="node core">
          <div className="visual">
            <div className="mark">
              <Badge icon={a.icon} size={43} />
            </div>
          </div>
          <div>
            <b>{a.name}</b>
            <span>
              {a.provider !== 'rules'
                ? providerName(a.provider) + ' · ' + (a.tools.length + a.mcp.length) + ' verktyg'
                : a.description || 'Öppna inställningarna för att beskriva uppgiften.'}
            </span>
          </div>
          <Pencil size={20} />
          <i />
          <i className="in" />
        </button>
        <button className="addLink" title="Konfigurera åtgärd" onClick={() => edit('action')}>
          <Plus size={18} />
        </button>
        <button className="node output" onClick={() => edit('action')}>
          <i className="in" />
          <div className="visual">
            <Out size={40} />
          </div>
          <div>
            <b>
              {a.teams && a.reply
                ? 'Svar i Teams'
                : a.snow && a.notify
                  ? 'Larm i Teams'
                  : 'Körningslogg'}
            </b>
            <span>
              {a.teams && a.reply
                ? a.snow && a.notify
                  ? 'Tråd och kanallarm'
                  : 'I samma tråd'
                : a.snow && a.notify
                  ? 'I vald kanal'
                  : 'Endast lokalt'}
            </span>
          </div>
        </button>
      </div>
      <div className="zoom">
        <button aria-label="Zooma ut" disabled={zoom < 0.6} onClick={() => Z((z) => z - 0.1)}>
          <Minus size={17} />
        </button>
        <button title="Nollställ zoom" onClick={() => Z(1)}>
          {Math.round(zoom * 100)}%
        </button>
        <button aria-label="Zooma in" disabled={zoom > 1.7} onClick={() => Z((z) => z + 0.1)}>
          <Plus size={17} />
        </button>
        <em />
        <button
          title="Centrera"
          onClick={() => {
            Z(1)
            O({ x: 0, y: 0 })
          }}
        >
          <Maximize size={18} />
        </button>
      </div>
    </div>
  )
}
