// Legacy hardcoded scale — kept for backward compat where no institution scale is set
export const VALORES_CONCEPTUALES = [
  { codigo: 'E',  label: 'Excelente' },
  { codigo: 'MB', label: 'Muy Bueno' },
  { codigo: 'B',  label: 'Bueno' },
  { codigo: 'S',  label: 'Suficiente' },
  { codigo: 'R',  label: 'Regular' },
  { codigo: 'I',  label: 'Insuficiente' },
] as const

export type CodigoConceptual = typeof VALORES_CONCEPTUALES[number]['codigo']

export function labelConceptual(codigo: string): string {
  return VALORES_CONCEPTUALES.find(v => v.codigo === codigo)?.label ?? codigo
}

// Institution-scoped conceptual scale
export type EscalaConceptualValor = {
  codigo: string
  label: string
  orden: number  // 1 = best grade, higher = worse
}

/** Returns the label from the institution's scale, falling back to the legacy map. */
export function labelFromScale(codigo: string, valores: EscalaConceptualValor[]): string {
  return valores.find(v => v.codigo === codigo)?.label ?? labelConceptual(codigo)
}

/**
 * Returns true if the grade passes, false if it fails, null if the lookup fails
 * (unknown code or missing scale data).
 */
export function isAprobadoConceptual(
  codigo: string,
  valores: EscalaConceptualValor[],
  aprobacionCodigo: string,
): boolean | null {
  const val    = valores.find(v => v.codigo === codigo)
  const minimo = valores.find(v => v.codigo === aprobacionCodigo)
  if (!val || !minimo) return null
  return val.orden <= minimo.orden
}
