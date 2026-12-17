// Datos simulados (modo demo). Misma forma que la vista `analytics_events` del esquema real.
import { addDays, todayLima } from './dates'
import { DEMO_SYSTEMS, DEMO_TENANT_LABELS, profileOf } from '../config/systems'
import * as agg from './aggregate'
import { demoPanel } from './demoPanels'

function rng(seed) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const TENANTS = [
  { id: 'entel', base: 150, growth: 0.5, pool: 2200 },
  { id: 'demo_banco', base: 95, growth: 0.15, pool: 1500 },
  { id: 'demo_retail', base: 60, growth: -0.1, pool: 1000 },
  { id: 'demo_bebidas', base: 35, growth: 0.8, pool: 700 },
]
const PRIZES = [
  [200, 0.4],
  [400, 0.28],
  [800, 0.16],
  [2000, 0.09],
  [4500, 0.05],
  [10000, 0.02],
]
const RACHA_PRIZES = [500, 500, 700, 700, 1000, 1000, 1500]
// Sistemas cuyo valor es dinero (premios en soles): ruleta, racha, trabajo técnico y cocina/reparto
const COST_SYSTEMS = new Set([DEMO_SYSTEMS[0].id, DEMO_SYSTEMS[2].id, DEMO_SYSTEMS[3].id, DEMO_SYSTEMS[4].id])
const COMBOS = [['Dúo Salsatón', 0.34], ['Combo Familiar', 0.22], ['Alitas x6', 0.2], ['Tenders x5', 0.16], ['Combo Personal', 0.08]]
const HOUR_W =[2, 1, 1, 1, 1, 2, 3, 4, 5, 6, 6, 7, 8, 8, 8, 9, 10, 12, 15, 18, 20, 18, 11, 5]
const DAYS = 60

function pickWeighted(r, pairs) {
  const total = pairs.reduce((s, p) => s + p[1], 0)
  let x = r() * total
  for (const [v, w] of pairs) if ((x -= w) <= 0) return v
  return pairs[0][0]
}
const hourPairs = HOUR_W.map((w, h) => [h, w])
const hex = (r, n) => Array.from({ length: n }, () => Math.floor(r() * 16).toString(16)).join('')

function generate() {
  const r = rng(20260101)
  const today = todayLima()
  const rows = []
  let seq = 0
  for (const t of TENANTS) {
    const streaks = new Map() // jugador -> { day, dia } último reclamo de racha
    const coded = new Set() // jugadores que ya recibieron su código (uno por jugador)
    const pool = Array.from({ length: t.pool }, () => hex(r, 16))
    for (let i = DAYS - 1; i >= 0; i--) {
      const day = addDays(today, -i)
      const dow = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7
      const trend = 1 + (t.growth * (DAYS - i)) / DAYS
      const weekend = dow >= 5 ? 1.3 : dow === 4 ? 1.1 : 1
      // Caída simulada de ayer en un cliente, para mostrar la alerta de caída en el modo demo
      const dip = t.id === 'demo_bebidas' && i === 1 ? 0.35 : 1
      const active = Math.max(3, Math.round(t.base * trend * weekend * dip * (0.85 + r() * 0.3)))
      const players = new Set()
      while (players.size < Math.min(active, pool.length)) players.add(pool[Math.floor(r() * pool.length)])
      const [y, m, d] = day.split('-').map(Number)
      // `x`: datos propios del sistema (día de racha, antena, duración...) que usa el panel por sistema
      const mk = (system, user, flag, event, value, x = {}) => {
        const hour = pickWeighted(r, hourPairs)
        const ts = new Date(Date.UTC(y, m - 1, d, hour + 5, Math.floor(r() * 60), Math.floor(r() * 60)))
        if (ts > new Date()) return // no generar eventos en el futuro
        rows.push({
          id: `demo-${++seq}`, system, tenant: t.id, ts: ts.toISOString(), day,
          user_id: user, flag, event, value, cost: COST_SYSTEMS.has(system) ? value : null,
          _hour: hour, _dow: dow, _x: x,
        })
      }
      for (const u of players) {
        const prize = pickWeighted(r, PRIZES)
        mk(DEMO_SYSTEMS[0].id, u, `S/ ${prize}`, 'giro', prize) // un giro por jugador y día
        if (r() < 0.4) {
          const n = 1 + Math.floor(r() * 5)
          for (let k = 0; k < n; k++) {
            const ok = r() < 0.62
            mk(DEMO_SYSTEMS[1].id, u, ok ? 'correcta' : 'incorrecta', 'respuesta', ok ? 1 : 0)
          }
        }
        // Racha diaria: la racha sigue si reclamó ayer; al día 7 se entrega el auto y vuelve al día 1
        if (r() < 0.5) {
          const st = streaks.get(u)
          const dia = st && st.day === addDays(day, -1) ? (st.dia % 7) + 1 : 1
          streaks.set(u, { day, dia })
          mk(DEMO_SYSTEMS[2].id, u, `Día ${dia}`, 'reclamo', RACHA_PRIZES[dia - 1], { dia })
          if (dia === 7) mk(DEMO_SYSTEMS[2].id, u, 'Día 7', 'auto_entregado', 0, { dia })
        }
        // Trabajo de técnico: un turno con inicio, 0 a 3 reparaciones y (casi siempre) salida
        if (r() < 0.1) {
          const ses = `ses-${++seq}`
          const nReps = pickWeighted(r, [[0, 0.5], [1, 0.25], [2, 0.15], [3, 0.1]])
          const trabajo = DEMO_SYSTEMS[3].id
          mk(trabajo, u, null, 'tecnico_inicio', 0, { ses })
          for (let k = 0; k < nReps; k++) {
            const falla = r() < 0.55 ? 'Panels' : 'Electrical'
            const paid = r() < 0.9
            mk(trabajo, u, falla, paid ? 'reparacion' : 'reparacion_sin_pago', paid ? 650 : 0, {
              ses, falla, antena: `Model5GAntena_${1 + Math.floor(r() * 6)}`, dur: 20 + Math.floor(r() * 260),
            })
          }
          if (r() < 0.85) {
            mk(trabajo, u, null, 'tecnico_salida', 0, {
              ses, motivo: r() < 0.7 ? 'desconexion' : 'cambio_rol', dur: 15 + Math.floor(r() * 500),
            })
          }
        }
        // Popeyes: un turno de cocinero (pedidos de combos) o de repartidor (ruta de 5 entregas)
        if (r() < 0.07) {
          const pop = DEMO_SYSTEMS[4].id
          const rol = r() < 0.55 ? 'cocinero' : 'repartidor'
          const ses = `ses-${++seq}`
          const fin = r() < 0.85
          mk(pop, u, rol, 'turno_inicio', 0, { ses, rol, fin, dur: 40 + Math.floor(r() * 900) })
          if (rol === 'cocinero') {
            const n = 1 + Math.floor(r() * 5)
            for (let k = 0; k < n; k++) mk(pop, u, rol, 'pedido_entregado', 340, { ses, rol, combo: pickWeighted(r, COMBOS), tienda: 'Popeyes' })
          } else {
            const delivered = r() < 0.6 ? 5 : 1 + Math.floor(r() * 4)
            for (let k = 1; k <= delivered; k++) {
              mk(pop, u, rol, 'pedido_entregado', 150, { ses, rol, destino: `Door_${1 + Math.floor(r() * 6)}`, tienda: 'Popeyes', done: k === 5 })
            }
          }
          if (fin && !coded.has(u) && r() < 0.35) {
            coded.add(u)
            mk(DEMO_SYSTEMS[5].id, u, r() < 0.6 ? 'WEB' : 'SALON', 'codigo_entregado', null)
          }
        }
      }
    }
  }
  return rows
}

let cache
const all = () => (cache ??= generate())
const wait = (ms = 220) => new Promise((res) => setTimeout(res, ms))
const sub = (f) => agg.filterRows(all(), f)

export const demoBackend = {
  async options() {
    await wait(120)
    return {
      tenants: Object.keys(DEMO_TENANT_LABELS),
      systems: DEMO_SYSTEMS.map((s) => s.id),
    }
  },
  async kpis(f) { await wait(); return agg.kpis(sub(f)) },
  async series(f, g) { await wait(); return agg.series(sub(f), g) },
  async breakdown(f, dim) { await wait(); return agg.breakdown(sub(f), dim) },
  async flags(f, limit) { await wait(); return agg.topFlags(sub(f), limit) },
  async heatmap(f) { await wait(); return agg.heatmap(sub(f)) },
  async events(f, opts) { await wait(150); return agg.eventsPage(sub(f), opts) },
  async cost(f, g) { await wait(); return agg.cost(sub(f), g) },
  async newReturning(f, g) { await wait(); return agg.newReturning(agg.scopeRows(all(), f), f, g) },
  async retention(f, g) { await wait(300); return agg.retention(agg.scopeRows(all(), f), f, g) },
  async compare(f, dim, segments) { await wait(); return agg.compare(agg.scopeRows(all(), f), f, dim, segments) },
  async systemPanel(f, profile, g) {
    await wait()
    // `inRange`: todos los sistemas del periodo y las marcas elegidas (sin el filtro de sistemas), porque
    // el panel de códigos cruza con los jugadores del minijuego.
    const inRange = all().filter((r) => r.day >= f.from && r.day <= f.to && (!f.tenants?.length || f.tenants.includes(r.tenant)))
    return demoPanel(profile, sub(f).filter((r) => profileOf(r.system, true) === profile), g, inRange)
  },
}
