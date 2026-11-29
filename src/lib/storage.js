// Capa de almacenamiento (reportes y vistas de filtros). Hoy usa localStorage; para pasar a
// Supabase basta con reemplazar estos objetos por otros con la misma interfaz (todo async):
//   list() -> item[] | get(id) | save(item) -> item | remove(id)
// Report = { id, name, items: [{uid, type, title, config?}], query: string, updatedAt: ISO }
// View   = { id, name, query: string, updatedAt: ISO }
// Note   = { id, date: 'YYYY-MM-DD', text, updatedAt: ISO }

function makeLocalStore(key) {
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? '[]')
    } catch {
      return []
    }
  }
  const write = (list) => {
    try {
      localStorage.setItem(key, JSON.stringify(list))
    } catch {
      throw new Error('No se pudo guardar (almacenamiento del navegador no disponible).')
    }
  }
  return {
    async list() {
      return read().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    },
    async get(id) {
      return read().find((r) => r.id === id) ?? null
    },
    async save(item) {
      const list = read()
      const saved = {
        ...item,
        id: item.id ?? globalThis.crypto?.randomUUID?.() ?? String(Date.now()),
        updatedAt: new Date().toISOString(),
      }
      const i = list.findIndex((r) => r.id === saved.id)
      if (i >= 0) list[i] = saved
      else list.push(saved)
      write(list)
      return saved
    },
    async remove(id) {
      write(read().filter((r) => r.id !== id))
    },
  }
}

export const reportStorage = makeLocalStore('pc-analytics:reports:v1')
export const viewStorage = makeLocalStore('pc-analytics:views:v1')
export const annotationStorage = makeLocalStore('pc-analytics:annotations:v1')
