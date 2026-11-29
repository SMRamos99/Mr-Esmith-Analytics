import { useEffect, useRef, useState } from 'react'
import { animate, motion, useReducedMotion } from 'framer-motion'
import { formatNumber } from '../lib/format'

export function AnimatedNumber({ value, format = formatNumber }) {
  const reduce = useReducedMotion()
  const [shown, setShown] = useState(reduce ? value : 0)
  const last = useRef(reduce ? value : 0)
  useEffect(() => {
    if (reduce) { setShown(value); return }
    const c = animate(last.current, value, {
      duration: 0.9,
      ease: 'easeOut',
      onUpdate: (v) => { last.current = v; setShown(v) },
    })
    return () => c.stop()
  }, [value, reduce])
  return <span>{format(Math.round(shown))}</span>
}

export function Card({ title, subtitle, actions, children, className = '', busy }) {
  return (
    <motion.section
      className={`card ${className}${busy ? ' is-busy' : ''}`}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
    >
      {(title || actions) && (
        <header className="card-head">
          <div>
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </motion.section>
  )
}

export function Segmented({ label, options, value, onChange }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          className={value === o.id ? 'on' : ''}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function MultiSelect({ label, options, value, onChange, allLabel }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const toggle = (v) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])
  const summary =
    value.length === 0 ? allLabel
      : value.length === 1 ? options.find((o) => o.value === value[0])?.label ?? value[0]
        : `${value.length} seleccionados`

  return (
    <div className="msel" ref={ref}>
      <button type="button" className="field" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="field-label">{label}</span>
        <span className="field-value">{summary}</span>
        <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
      </button>
      {open && (
        <div className="popover" role="listbox" aria-multiselectable="true" aria-label={label}>
          {options.length === 0 && <p className="muted pad">Sin opciones</p>}
          {options.map((o) => (
            <label key={o.value} className="opt">
              <input type="checkbox" checked={value.includes(o.value)} onChange={() => toggle(o.value)} />
              <span className="dot" style={{ background: o.color }} />
              {o.label}
            </label>
          ))}
          {value.length > 0 && (
            <button type="button" className="link" onClick={() => onChange([])}>Limpiar selección</button>
          )}
        </div>
      )}
    </div>
  )
}
