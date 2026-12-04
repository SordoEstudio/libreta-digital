export type EscalaOpcion = {
  codigo: string
  label: string
  orden: number
  aprobado: boolean
}

// Alias kept for gradual migration
export type EscalaConceptualValor = EscalaOpcion

export function labelFromScale(codigo: string, opciones: EscalaOpcion[]): string {
  return opciones.find(v => v.codigo === codigo)?.label ?? codigo
}

export function isAprobadoConceptual(codigo: string, opciones: EscalaOpcion[]): boolean | null {
  return opciones.find(v => v.codigo === codigo)?.aprobado ?? null
}
