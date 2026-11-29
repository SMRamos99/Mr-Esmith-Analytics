// Anotaciones sobre la gráfica de tiempo ("cambié el flag X el 12/11").
// Se guardan con la misma capa de storage que reportes y vistas (hoy localStorage del navegador).
import { annotationStorage } from './storage'

const EVT = 'pc-annotations-changed'

/** Notas dentro del rango, ordenadas por fecha y numeradas (el número es el que se ve en la gráfica). */
export function visibleNotes(list, from, to) {
  return list
    .filter((n) => n.date >= from && n.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date) || a.updatedAt.localeCompare(b.updatedAt))
    .map((n, i) => ({ ...n, n: i + 1 }))
}

export async function addNote(date, text) {
  const saved = await annotationStorage.save({ date, text: text.trim() })
  window.dispatchEvent(new Event(EVT))
  return saved
}

export async function removeNote(id) {
  await annotationStorage.remove(id)
  window.dispatchEvent(new Event(EVT))
}

export const listNotes = () => annotationStorage.list()
export const NOTES_EVENT = EVT
