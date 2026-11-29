import { useEffect, useState } from 'react'
import { Card } from './ui'
import { EmptyState, ErrorState, Skeleton } from './States'
import { useAsync, useDebounced } from '../hooks/hooks'
import { fetchEvents } from '../lib/queries'
import { formatNumber, formatTs, shortId } from '../lib/format'
import { colorFor } from '../lib/theme'

const COLS = [
  { id: 'ts', label: 'Fecha y hora' },
  { id: 'system', label: 'Sistema' },
  { id: 'tenant', label: 'Cliente' },
  { id: 'user_id', label: 'Usuario' },
  { id: 'event', label: 'Evento' },
  { id: 'flag', label: 'Flag' },
  { id: 'value', label: 'Valor', num: true },
]
const PAGE = 15

export default function EventsTable({ title, filters, className, pageSize = PAGE }) {
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('ts')
  const [dir, setDir] = useState('desc')
  const [page, setPage] = useState(0)
  const q = useDebounced(search)
  const filterKey = JSON.stringify([filters.from, filters.to, filters.tenants, filters.systems])

  useEffect(() => setPage(0), [filterKey, q, sort, dir])

  const a = useAsync(
    () => fetchEvents(filters, { search: q, sort, dir, page, pageSize }),
    `${filterKey}|${q}|${sort}|${dir}|${page}`,
  )
  const total = a.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / pageSize))

  const onSort = (id) => {
    if (sort === id) setDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else { setSort(id); setDir('desc') }
  }

  return (
    <Card
      title={title}
      subtitle={a.data ? `${formatNumber(total)} eventos` : 'Cargando…'}
      className={className}
      busy={a.status === 'loading' && a.data}
      actions={
        <input
          className="search"
          type="search"
          placeholder="Buscar usuario, flag, cliente…"
          aria-label="Buscar eventos"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      }
    >
      {!a.data && a.status === 'error' ? (
        <ErrorState error={a.error} onRetry={a.reload} />
      ) : !a.data ? (
        <Skeleton h={320} />
      ) : a.data.rows.length === 0 ? (
        <EmptyState title="Sin eventos" hint={q ? 'Ninguno coincide con la búsqueda.' : undefined} />
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {COLS.map((c) => (
                    <th key={c.id} className={c.num ? 'num' : ''} aria-sort={sort === c.id ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                      <button type="button" onClick={() => onSort(c.id)}>
                        {c.label}<span aria-hidden="true">{sort === c.id ? (dir === 'asc' ? ' ↑' : ' ↓') : ''}</span>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {a.data.rows.map((r) => (
                  <tr key={r.id}>
                    <td>{formatTs(r.ts)}</td>
                    <td><i className="dot" style={{ background: colorFor(r.system) }} />{r.systemLabel}</td>
                    <td>{r.tenantLabel}</td>
                    <td className="mono" title={r.user_id}>{shortId(r.user_id)}</td>
                    <td>{r.event}</td>
                    <td>{r.flag ?? '–'}</td>
                    <td className="num mono">{r.value == null ? '–' : formatNumber(r.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pager">
            <span>Página {page + 1} de {formatNumber(pages)}</span>
            <div>
              <button type="button" className="btn" disabled={page === 0} onClick={() => setPage(0)}>«</button>
              <button type="button" className="btn" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Anterior</button>
              <button type="button" className="btn" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>Siguiente</button>
            </div>
          </div>
        </>
      )}
    </Card>
  )
}
