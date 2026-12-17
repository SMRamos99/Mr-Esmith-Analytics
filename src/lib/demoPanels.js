// Panel por sistema en modo demo. Devuelve la misma forma que las funciones SQL
// `analytics_panel_<perfil>` (sql/06_paneles_sistema.sql), calculada sobre las filas simuladas.
import { bucketOf } from './dates'
import { profileOf } from '../config/systems'

const uniq = (rows) => new Set(rows.map((r) => r.user_id)).size
const sum = (rows, fn) => rows.reduce((s, r) => s + fn(r), 0)
const avg = (xs) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : 0)

function groupBy(rows, key) {
  const m = new Map()
  for (const r of rows) {
    const k = key(r)
    if (k == null) continue
    if (!m.has(k)) m.set(k, [])
    m.get(k).push(r)
  }
  return m
}

const seriesBy = (rows, g, fn) =>
  [...groupBy(rows, (r) => bucketOf(r.day, g))]
    .map(([bucket, rs]) => ({ bucket, ...fn(rs) }))
    .sort((a, b) => a.bucket.localeCompare(b.bucket))

const bucketOfDur = (s, limits) => {
  const i = limits.findIndex((l) => s <= l)
  return i === -1 ? limits.length + 1 : i + 1
}
const REPAIR_LIMITS = [30, 60, 120, 180, 300]
const SHIFT_LIMITS = [60, 180, 300, 600, 1800]
const hist = (values) => [...groupBy(values, (v) => v)].map(([bucket, vs]) => ({ bucket, n: vs.length })).sort((a, b) => a.bucket - b.bucket)

function ruleta(rows, g) {
  const perPlayer = [...groupBy(rows, (r) => r.user_id).values()].map((rs) => Math.min(rs.length, 4))
  return {
    kpis: {
      spins: rows.length,
      paid: rows.filter((r) => r.value > 0).length,
      players: uniq(rows),
      cost: sum(rows, (r) => r.value ?? 0),
      max_prize: Math.max(0, ...rows.map((r) => r.value ?? 0)),
      big_wins: rows.filter((r) => r.value >= 2000).length,
    },
    series: seriesBy(rows, g, (rs) => ({ spins: rs.length, players: uniq(rs), cost: sum(rs, (r) => r.value ?? 0) })),
    prizes: [...groupBy(rows, (r) => r.value)]
      .map(([prize, rs]) => ({ prize, spins: rs.length, cost: prize * rs.length }))
      .sort((a, b) => a.prize - b.prize),
    per_player: hist(perPlayer).map((h) => ({ spins: h.bucket, players: h.n })),
  }
}

function racha(rows, g) {
  const claims = rows.filter((r) => r.event === 'reclamo')
  const cars = rows.filter((r) => r.event === 'auto_entregado')
  return {
    kpis: {
      claims: claims.length,
      paid: claims.filter((r) => r.value > 0).length,
      players: uniq(rows),
      cars: cars.length,
      completed: uniq(claims.filter((r) => r._x.dia === 7)),
      cost: sum(rows, (r) => r.value ?? 0),
    },
    series: seriesBy(rows, g, (rs) => ({
      claims: rs.filter((r) => r.event === 'reclamo').length,
      cars: rs.filter((r) => r.event === 'auto_entregado').length,
      players: uniq(rs),
      cost: sum(rs, (r) => r.value ?? 0),
    })),
    days: Array.from({ length: 7 }, (_, i) => {
      const day = i + 1
      const c = claims.filter((r) => r._x.dia === day)
      return {
        day, claims: c.length, players: uniq(c), cost: sum(c, (r) => r.value ?? 0),
        cars: cars.filter((r) => r._x.dia === day).length,
      }
    }),
  }
}

function trabajo(rows, g) {
  const isRep = (r) => r.event === 'reparacion' || r.event === 'reparacion_sin_pago'
  const reps = rows.filter(isRep)
  const ses = [...groupBy(rows, (r) => r._x.ses).values()].map((rs) => {
    const sal = rs.find((r) => r.event === 'tecnico_salida')
    return {
      hasIni: rs.some((r) => r.event === 'tecnico_inicio'), hasSal: !!sal,
      reps: rs.filter(isRep).length, dur: sal?._x.dur ?? null, motivo: sal?._x.motivo ?? null,
    }
  })
  const shifts = ses.filter((s) => s.hasIni)
  const closed = shifts.filter((s) => s.hasSal && s.dur != null)
  const repCount = (r) => rows.filter((x) => x.event === r).length
  const by = (key) => [...groupBy(reps, (r) => r._x[key])]
  return {
    kpis: {
      technicians: uniq(rows),
      shifts: shifts.length,
      open_shifts: shifts.filter((s) => !s.hasSal).length,
      shifts_with_repair: shifts.filter((s) => s.reps > 0).length,
      repairs: repCount('reparacion'),
      unpaid: repCount('reparacion_sin_pago'),
      cost: sum(rows, (r) => r.value ?? 0),
      avg_repair_s: avg(reps.map((r) => r._x.dur)),
      avg_shift_s: avg(closed.map((s) => s.dur)),
    },
    series: seriesBy(rows, g, (rs) => ({
      shifts: rs.filter((r) => r.event === 'tecnico_inicio').length,
      repairs: rs.filter(isRep).length,
      players: uniq(rs),
      cost: sum(rs, (r) => r.value ?? 0),
    })),
    faults: by('falla').map(([falla, rs]) => ({
      falla, repairs: rs.length, paid: rs.filter((r) => r.event === 'reparacion').length, avg_s: avg(rs.map((r) => r._x.dur)),
    })).sort((a, b) => b.repairs - a.repairs),
    antennas: by('antena').map(([antena, rs]) => ({
      antena, repairs: rs.length,
      electrical: rs.filter((r) => r._x.falla === 'Electrical').length,
      panels: rs.filter((r) => r._x.falla === 'Panels').length,
      avg_s: avg(rs.map((r) => r._x.dur)),
    })).sort((a, b) => b.repairs - a.repairs || a.antena.localeCompare(b.antena)).slice(0, 10),
    repair_dur: hist(reps.map((r) => bucketOfDur(r._x.dur, REPAIR_LIMITS))),
    shift_dur: hist(closed.map((s) => bucketOfDur(s.dur, SHIFT_LIMITS))),
    exits: [...groupBy(closed.filter((s) => s.motivo), (s) => s.motivo)]
      .map(([motivo, ss]) => ({ motivo, shifts: ss.length, avg_s: avg(ss.map((s) => s.dur)) }))
      .sort((a, b) => b.shifts - a.shifts),
    rep_per_shift: [...groupBy(shifts, (s) => Math.min(s.reps, 3))]
      .map(([n, ss]) => ({ reps: n, shifts: ss.length })).sort((a, b) => a.reps - b.reps),
  }
}

function popeyesTrabajo(rows, g) {
  const ini = rows.filter((r) => r.event === 'turno_inicio')
  const fin = ini.filter((r) => r._x.fin)
  const ped = rows.filter((r) => r.event === 'pedido_entregado')
  const ofRol = (rs, rol) => rs.filter((r) => r.flag === rol)
  const ordersBySes = groupBy(ped, (r) => r._x.ses)
  const cost = (rs) => sum(rs, (r) => r.value ?? 0)
  const routes = [...groupBy(ofRol(ped, 'repartidor'), (r) => r._x.ses).values()]
  const routeCount = (done) => routes.filter((rs) => rs.some((r) => r._x.done) === done).length
  return {
    kpis: {
      workers: uniq(rows),
      cooks: uniq(ofRol(rows, 'cocinero')),
      couriers: uniq(ofRol(rows, 'repartidor')),
      shifts: ini.length,
      open_shifts: ini.length - fin.length,
      orders: ped.length,
      cook_orders: ofRol(ped, 'cocinero').length,
      deliveries: ofRol(ped, 'repartidor').length,
      routes_done: ped.filter((r) => r._x.done).length,
      paid: ped.filter((r) => r.value > 0).length,
      cost: cost(rows),
      avg_shift_s: avg(fin.map((r) => r._x.dur)),
    },
    series: seriesBy(rows, g, (rs) => {
      const p = rs.filter((r) => r.event === 'pedido_entregado')
      return {
        cook_orders: ofRol(p, 'cocinero').length, deliveries: ofRol(p, 'repartidor').length,
        shifts: rs.filter((r) => r.event === 'turno_inicio').length, players: uniq(rs), cost: cost(rs),
      }
    }),
    roles: ['cocinero', 'repartidor'].map((rol, i) => {
      const sh = ofRol(ini, rol)
      const done = sh.filter((r) => r._x.fin)
      const p = ofRol(ped, rol)
      return {
        rol, pos: i + 1, workers: uniq(ofRol(rows, rol)), shifts: sh.length, finished: done.length,
        avg_shift_s: avg(done.map((r) => r._x.dur)), orders: p.length, paid: p.filter((r) => r.value > 0).length, cost: cost(p),
      }
    }),
    combos: [...groupBy(ofRol(ped, 'cocinero'), (r) => r._x.combo)]
      .map(([combo, rs]) => ({ combo, orders: rs.length, cost: cost(rs) }))
      .sort((a, b) => b.orders - a.orders || a.combo.localeCompare(b.combo)).slice(0, 10),
    stores: [...groupBy(ped, (r) => r._x.tienda)]
      .map(([tienda, rs]) => ({
        tienda, cook_orders: ofRol(rs, 'cocinero').length, deliveries: ofRol(rs, 'repartidor').length, cost: cost(rs),
      })).sort((a, b) => b.cook_orders + b.deliveries - (a.cook_orders + a.deliveries)).slice(0, 8),
    destinations: [...groupBy(ofRol(ped, 'repartidor'), (r) => r._x.destino)]
      .map(([destino, rs]) => ({ destino, deliveries: rs.length }))
      .sort((a, b) => b.deliveries - a.deliveries || a.destino.localeCompare(b.destino)).slice(0, 10),
    route_status: [
      { status: 'completed', shifts: routeCount(true) },
      { status: 'incomplete', shifts: routeCount(false) },
    ].filter((x) => x.shifts > 0),
    shift_dur: hist(fin.map((r) => bucketOfDur(r._x.dur, SHIFT_LIMITS))),
    orders_per_shift: hist(ini.map((r) => Math.min(5, ordersBySes.get(r._x.ses)?.length ?? 0)))
      .map((h) => ({ orders: h.bucket, shifts: h.n })),
  }
}

function popeyesCodigos(rows, g, all) {
  const players = new Set(all.filter((r) => profileOf(r.system, true) === 'popeyes_trabajo' && r.event === 'turno_inicio').map((r) => r.user_id))
  const coded = new Set(rows.map((r) => r.user_id))
  const of = (rs, t) => rs.filter((r) => r.flag === t).length
  return {
    kpis: {
      codes: rows.length, web: of(rows, 'WEB'), salon: of(rows, 'SALON'),
      played: players.size, converted: [...players].filter((u) => coded.has(u)).length,
    },
    series: seriesBy(rows, g, (rs) => ({ codes: rs.length, web: of(rs, 'WEB'), salon: of(rs, 'SALON') })),
  }
}

const BUILDERS = { ruleta, racha, trabajo, popeyes_trabajo: popeyesTrabajo, popeyes_codigos: popeyesCodigos }
export const demoPanel = (profile, rows, g, all = rows) => BUILDERS[profile](rows, g, all)
