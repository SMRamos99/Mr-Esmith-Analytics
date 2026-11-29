// Aproximación de Abramowitz-Stegun para la CDF normal estándar
function normCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z))
  const d = 0.3989423 * Math.exp((-z * z) / 2)
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))))
  return z > 0 ? 1 - p : p
}

/**
 * Prueba z de dos proporciones (bilateral). Devuelve null si no hay muestra en alguno de los grupos.
 * x = éxitos, n = tamaño de muestra.
 */
export function twoProportionTest(x1, n1, x2, n2) {
  if (!n1 || !n2) return null
  const p1 = x1 / n1
  const p2 = x2 / n2
  const pool = (x1 + x2) / (n1 + n2)
  const se = Math.sqrt(pool * (1 - pool) * (1 / n1 + 1 / n2))
  if (se === 0) return { p1, p2, z: 0, p: 1, significant: false, small: n1 < 30 || n2 < 30 }
  const z = (p1 - p2) / se
  const p = 2 * (1 - normCdf(Math.abs(z)))
  return { p1, p2, z, p, significant: p < 0.05, small: n1 < 30 || n2 < 30 }
}
