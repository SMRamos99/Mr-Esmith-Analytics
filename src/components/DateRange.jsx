// Calendario para elegir un rango exacto de días: primer clic = inicio, segundo = fin.
// Dos clics en el mismo día seleccionan ese único día.
import { useEffect, useRef, useState } from 'react'
import { addDays, nextBucket, startOfMonth } from '../lib/dates'

const utc = (s) => new Date(`${s}T12:00:00Z`)
const format = (s, opts) => new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', ...opts }).format(utc(s))
const short = (s) => format(s, { day: 'numeric', month: 'short', year: 'numeric' })

export default function DateRange({ from, to, max, open, setOpen, onPick }) {
  const [month, setMonth] = useState(() => startOfMonth(to))
  const [start, setStart] = useState(null) // inicio elegido, a la espera del fin
  const [hover, setHover] = useState(null)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    setMonth(startOfMonth(to))
    setStart(null)
    setHover(null)
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (d) => {
    if (!start) { setStart(d); return }
    const [a, b] = d < start ? [d, start] : [start, d]
    onPick(a, b)
    setOpen(false)
  }

  const next = nextBucket(month, 'month')
  const blanks = (utc(month).getUTCDay() + 6) % 7 // la semana empieza el lunes
  const days = []
  for (let d = month; d < next; d = addDays(d, 1)) days.push(d)

  // Rango resaltado: el elegido, o el que se está armando
  const end = start ? hover ?? start : to
  const [lo, hi] = start ? (end < start ? [end, start] : [start, end]) : [from, to]

  return (
    <div className="msel" ref={ref}>
      <button type="button" className="field" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="field-label">Días</span>
        <span className="field-value">{from === to ? short(from) : `${short(from)} – ${short(to)}`}</span>
      </button>
      {open && (
        <div className="popover cal" role="dialog" aria-label="Elegir rango de días">
          <div className="cal-head">
            <button type="button" className="icon" aria-label="Mes anterior" onClick={() => setMonth(startOfMonth(addDays(month, -1)))}>‹</button>
            <strong>{format(month, { month: 'long', year: 'numeric' })}</strong>
            <button type="button" className="icon" aria-label="Mes siguiente" disabled={next > max} onClick={() => setMonth(next)}>›</button>
          </div>
          <div className="cal-grid" onMouseLeave={() => setHover(null)}>
            {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <span key={i} className="cal-dow" aria-hidden="true">{d}</span>)}
            {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} />)}
            {days.map((d) => (
              <button
                key={d} type="button" disabled={d > max}
                className={`${d >= lo && d <= hi ? 'in' : ''}${d === lo || d === hi ? ' edge' : ''}`}
                aria-label={short(d)} aria-pressed={d >= lo && d <= hi}
                onMouseEnter={() => setHover(d)} onClick={() => pick(d)}
              >
                {Number(d.slice(8))}
              </button>
            ))}
          </div>
          <p className="muted cal-hint">{start ? `Desde ${short(start)}. Elige el último día.` : 'Elige el primer día del rango.'}</p>
        </div>
      )}
    </div>
  )
}
