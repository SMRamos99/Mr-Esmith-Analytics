// Agregaciones en memoria. Las usa el modo demo y replican lo que hacen las funciones RPC en SQL.
import { addDays, bucketOf, todayLima } from './dates'

const byScope = (r, { tenants, systems }) =>
  (!tenants?.length || tenants.includes(r.tenant)) && (!systems?.length || systems.includes(r.system))

export function filterRows(rows, f) {
  return rows.filter((r) => r.day >= f.from && r.day <= f.to && byScope(r, f))
}
/** Filas hasta `to` (sin límite inferior): para métricas que necesitan el historial. */
export function scopeRows(rows, f) {
  return rows.filter((r) => r.day <= f.to && byScope(r, f))
}

export function kpis(rows) {
  const users = new Set()
  const sessions = new Set()
  const flags = new Set()
  for (const r of rows) {
    users.add(r.user_id)
    sessions.add(`${r.user_id}|${r.day}`)
    if (r.flag != null) flags.add(`${r.system}|${r.flag}`)
  }
  return { events: rows.length, users: users.size, sessions: sessions.size, flags: flags.size }
}

export function series(rows, g) {
  const map = new Map()
  for (const r of rows) {
    const b = bucketOf(r.day, g)
    let e = map.get(b)
    if (!e) map.set(b, (e = { bucket: b, events: 0, users: new Set(), sessions: new Set(), flags: new Set() }))
    e.events++
    e.users.add(r.user_id)
    e.sessions.add(`${r.user_id}|${r.day}`)
    if (r.flag != null) e.flags.add(`${r.system}|${r.flag}`)
  }
  return [...map.values()].map((e) => ({
    bucket: e.bucket, events: e.events, users: e.users.size, sessions: e.sessions.size, flags: e.flags.size,
  }))
}

export function breakdown(rows, dim) {
  const map = new Map()
  for (const r of rows) {
    const k = dim === 'tenant' ? r.tenant : r.system
    let e = map.get(k)
    if (!e) map.set(k, (e = { key: k, events: 0, users: new Set() }))
    e.events++
    e.users.add(r.user_id)
  }
  return [...map.values()]
    .map((e) => ({ key: e.key, events: e.events, users: e.users.size }))
    .sort((a, b) => b.events - a.events)
}

export function topFlags(rows, limit = 10) {
  const map = new Map()
  for (const r of rows) {
    if (r.flag == null) continue
    const k = `${r.system}|${r.flag}`
    let e = map.get(k)
    if (!e) map.set(k, (e = { system: r.system, flag: r.flag, events: 0, users: new Set() }))
    e.events++
    e.users.add(r.user_id)
  }
  return [...map.values()]
    .map((e) => ({ system: e.system, flag: e.flag, events: e.events, users: e.users.size }))
    .sort((a, b) => b.events - a.events)
    .slice(0, limit)
}

// dow: 0 = lunes ... 6 = domingo (igual que SQL isodow - 1)
export function heatmap(rows) {
  const grid = new Map()
  for (const r of rows) {
    const k = r._dow * 24 + r._hour
    grid.set(k, (grid.get(k) ?? 0) + 1)
  }
  return [...grid.entries()].map(([k, events]) => ({ dow: Math.floor(k / 24), hour: k % 24, events }))
}

export function cost(rows, g) {
  const map = new Map()
  for (const r of rows) {
    if (r.cost == null) continue
    const k = `${bucketOf(r.day, g)}|${r.tenant}`
    let e = map.get(k)
    if (!e) map.set(k, (e = { bucket: bucketOf(r.day, g), tenant: r.tenant, cost: 0, events: 0 }))
    e.cost += r.cost
    if (r.cost > 0) e.events++ // igual que SQL: solo eventos con premio
  }
  return [...map.values()].sort((a, b) => a.bucket.localeCompare(b.bucket))
}

function firstDays(scope) {
  const first = new Map()
  for (const r of scope) {
    const cur = first.get(r.user_id)
    if (!cur || r.day < cur) first.set(r.user_id, r.day)
  }
  return first
}

export function newReturning(scope, { from }, g) {
  const first = firstDays(scope)
  const map = new Map()
  const seen = new Set()
  for (const r of scope) {
    if (r.day < from) continue
    const b = bucketOf(r.day, g)
    const key = `${b}|${r.user_id}`
    if (seen.has(key)) continue
    seen.add(key)
    let e = map.get(b)
    if (!e) map.set(b, (e = { bucket: b, new_users: 0, returning_users: 0 }))
    if (bucketOf(first.get(r.user_id), g) === b) e.new_users++
    else e.returning_users++
  }
  return [...map.values()].sort((a, b) => a.bucket.localeCompare(b.bucket))
}

const OFFSETS = [1, 3, 7, 14, 30]

export function retention(scope, { from, to }, g) {
  const today = todayLima()
  const users = new Map() // user -> Set(days)
  for (const r of scope) {
    if (r.day > today) continue
    let s = users.get(r.user_id)
    if (!s) users.set(r.user_id, (s = new Set()))
    s.add(r.day)
  }
  const cohorts = new Map()
  for (const days of users.values()) {
    const fd = [...days].sort()[0]
    if (fd < from || fd > to) continue
    const b = bucketOf(fd, g)
    let c = cohorts.get(b)
    if (!c) {
      c = { cohort: b, size: 0 }
      for (const n of OFFSETS) { c[`e${n}`] = 0; c[`r${n}`] = 0 }
      cohorts.set(b, c)
    }
    c.size++
    for (const n of OFFSETS) {
      const d = addDays(fd, n)
      if (d <= today) c[`e${n}`]++
      if (days.has(d)) c[`r${n}`]++
    }
  }
  return [...cohorts.values()].sort((a, b) => a.cohort.localeCompare(b.cohort))
}

export function compare(scope, { from, to }, dim, segments) {
  const key = (r) => (dim === 'flag' ? r.flag : dim === 'system' ? r.system : r.tenant)
  return segments.map((seg) => {
    const rows = scope.filter((r) => key(r) === seg)
    const inRange = rows.filter((r) => r.day >= from)
    const users = new Set(inRange.map((r) => r.user_id))
    const days = new Map()
    for (const r of rows) {
      let s = days.get(r.user_id)
      if (!s) days.set(r.user_id, (s = new Set()))
      s.add(r.day)
    }
    let elig = 0
    let ret = 0
    for (const s of days.values()) {
      const fd = [...s].sort()[0]
      if (fd >= from && fd <= addDays(to, -1)) {
        elig++
        if (s.has(addDays(fd, 1))) ret++
      }
    }
    const costRows = inRange.filter((r) => r.cost != null)
    return {
      segment: seg,
      events: inRange.length,
      users: users.size,
      cost: costRows.length ? costRows.reduce((s, r) => s + r.cost, 0) : null,
      d1_eligible: elig,
      d1_returned: ret,
    }
  }).filter((s) => s.events > 0)
}

export function eventsPage(rows, { search = '', sort = 'ts', dir = 'desc', limit = 25, offset = 0 }) {
  const q = search.trim().toLowerCase()
  let list = rows
  if (q) {
    list = rows.filter((r) =>
      [r.system, r.tenant, r.user_id, r.flag, r.event].some((v) => v != null && String(v).toLowerCase().includes(q)),
    )
  }
  const cols = ['ts', 'system', 'tenant', 'user_id', 'flag', 'event', 'value']
  const col = cols.includes(sort) ? sort : 'ts'
  const sign = dir === 'asc' ? 1 : -1
  const sorted = [...list].sort((a, b) => {
    const x = a[col]
    const y = b[col]
    if (x === y) return 0
    return (x > y ? 1 : -1) * sign
  })
  return { rows: sorted.slice(offset, offset + limit), total: sorted.length }
}
