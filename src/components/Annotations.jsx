import { useEffect, useRef, useState } from 'react'
import { addNote, removeNote } from '../lib/annotations'
import { todayLima } from '../lib/dates'

/** Botón + formulario para anotar un hecho en una fecha ("cambié el flag X"). */
export function AnnotateButton({ defaultDate, notify }) {
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState(defaultDate ?? todayLima())
  const [text, setText] = useState('')
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const submit = async (e) => {
    e.preventDefault()
    if (!text.trim() || !date) return
    try {
      await addNote(date, text)
      setText('')
      setOpen(false)
      notify?.('Anotación agregada')
    } catch (err) { notify?.(err.message, true) }
  }

  return (
    <div className="msel" ref={ref}>
      <button type="button" className="btn" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}>+ Anotar</button>
      {open && (
        <form className="popover note-form" role="dialog" aria-label="Nueva anotación" onSubmit={submit}>
          <label className="stack"><span>Fecha</span>
            <input className="text" type="date" max={todayLima()} required value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="stack"><span>¿Qué pasó ese día?</span>
            <input className="text" autoFocus maxLength={140} placeholder="Ej.: cambié el flag de premios" required value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <button className="btn primary" disabled={!text.trim()}>Agregar</button>
        </form>
      )}
    </div>
  )
}

export function NoteList({ notes, editable }) {
  if (!notes.length) return null
  return (
    <ol className="notes" aria-label="Anotaciones del periodo">
      {notes.map((n) => (
        <li key={n.id}>
          <span className="note-n">{n.n}</span>
          <time dateTime={n.date}>{n.date.slice(8)}/{n.date.slice(5, 7)}</time>
          <span className="note-t">{n.text}</span>
          {editable && <button type="button" className="icon danger" aria-label={`Borrar anotación ${n.n}`} onClick={() => removeNote(n.id)}>✕</button>}
        </li>
      ))}
    </ol>
  )
}
