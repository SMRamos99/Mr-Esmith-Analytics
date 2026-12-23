// Umbrales de las alertas del panel. staleHours y dropPct se pueden cambiar en Configuración.
export const ALERT_DEFAULTS = {
  staleHours: 12, // avisar si no llega ningún evento desde hace más de N horas
  dropPct: 40, // avisar si ayer un cliente cayó más de N% vs su promedio diario previo
  baselineDays: 7, // días previos usados como referencia
  minBaseline: 20, // eventos/día mínimos de referencia para evaluar caídas (evita ruido)
}

export const ALERTS = { ...ALERT_DEFAULTS }
