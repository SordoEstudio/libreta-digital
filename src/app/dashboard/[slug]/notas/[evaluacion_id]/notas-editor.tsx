'use client'

import { useState, useMemo } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { Save, Loader2, Download, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import * as XLSX from 'xlsx'
import { VALORES_CONCEPTUALES, isAprobadoConceptual, type EscalaConceptualValor } from '@/lib/conceptual'
import { useInstitucionConfig } from '@/lib/institucion-config'

interface Alumno {
  id: string
  nombre: string
  apellido: string | null
}

interface NotaExistente {
  id: string
  alumno_id: string
  dimension_id: string | null
  valor_numerico: number | null
  valor_literal: string | null
  observacion: string | null
}

interface Dimension {
  id: string
  nombre: string
  tipo: string
}

interface NotasEditorProps {
  evaluacionId: string
  evaluacionNombre: string
  cursoNombre: string
  materiaNombre: string
  periodoNombre?: string | null
  alumnos: Alumno[]
  notasExistentes: NotaExistente[]
  dimensiones: Dimension[]
  slug: string
  notaAprobacion: number | null
  permiteRecuperatorio: boolean
  recuperatorioId: string | null
  esRecuperatorio: boolean
  esConcepto?: boolean
  // For recuperatorios: Map<alumno_id, Set<dim_id | '__none__'>> of eligible (failed) cells
  // null = not a recuperatorio, show all students
  eligibles?: Map<string, Set<string>> | null
  escalaMin?: number | null
  escalaMax?: number | null
  isCerrado?: boolean
  escalaConceptual?: EscalaConceptualValor[] | null
  conceptoAprobacion?: string | null
}

type SortDir = 'asc' | 'desc'

function displayNombre(a: Alumno) {
  return a.apellido ? `${a.apellido}, ${a.nombre}` : a.nombre
}

function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) return <ArrowUpDown className="size-3 ml-1 opacity-40" />
  return dir === 'asc'
    ? <ArrowUp className="size-3 ml-1" />
    : <ArrowDown className="size-3 ml-1" />
}

export function NotasEditor({
  evaluacionId, evaluacionNombre, cursoNombre, materiaNombre, periodoNombre,
  alumnos, notasExistentes, dimensiones, slug,
  notaAprobacion, permiteRecuperatorio, recuperatorioId, esRecuperatorio, esConcepto,
  eligibles, escalaMin, escalaMax, isCerrado,
  escalaConceptual, conceptoAprobacion,
}: NotasEditorProps) {
  const escalaConc = escalaConceptual ?? []
  const hasConceptoAprobacion = !!conceptoAprobacion && escalaConc.length > 0
  const { terminoRecuperatorio } = useInstitucionConfig()
  const hasDims = dimensiones.length > 0

  // Multi-dim state: valoresDim[alumnoId][dimId] = value string
  const [valoresDim, setValoresDim] = useState<Record<string, Record<string, string>>>(() => {
    const init: Record<string, Record<string, string>> = {}
    for (const alumno of alumnos) {
      init[alumno.id] = {}
      for (const dim of dimensiones) {
        const nota = notasExistentes.find(n => n.alumno_id === alumno.id && n.dimension_id === dim.id)
        init[alumno.id][dim.id] = nota?.valor_literal === 'A'
          ? 'A'
          : (nota?.valor_numerico?.toString() ?? nota?.valor_literal ?? '')
      }
    }
    return init
  })

  // Single-dim state: valores[alumnoId] = value string
  const notaMap = new Map(notasExistentes.filter(n => !n.dimension_id).map(n => [n.alumno_id, n]))
  const [valores, setValores] = useState<Record<string, string>>(() => {
    if (hasDims) return {}
    const init: Record<string, string> = {}
    for (const alumno of alumnos) {
      const nota = notaMap.get(alumno.id)
      init[alumno.id] = nota?.valor_literal === 'A' ? 'A' : (nota?.valor_numerico?.toString() ?? nota?.valor_literal ?? '')
    }
    return init
  })

  const [observaciones, setObservaciones] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {}
    for (const alumno of alumnos) {
      if (hasDims) {
        const nota = notasExistentes.find(n => n.alumno_id === alumno.id && n.dimension_id === dimensiones[0]?.id)
        init[alumno.id] = nota?.observacion ?? ''
      } else {
        init[alumno.id] = notaMap.get(alumno.id)?.observacion ?? ''
      }
    }
    return init
  })

  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [saving, setSaving] = useState(false)
  const [generando, setGenerando] = useState(false)
  const router = useRouter()

  const sortedAlumnos = useMemo(() => {
    const filtered = eligibles ? alumnos.filter(a => eligibles.has(a.id)) : alumnos
    return [...filtered].sort((a, b) => {
      const cmp = displayNombre(a).localeCompare(displayNombre(b), 'es')
      return sortDir === 'asc' ? cmp : -cmp
    })
  }, [alumnos, sortDir, eligibles])

  function handleChange(alumnoId: string, value: string) {
    setValores(prev => ({ ...prev, [alumnoId]: value }))
  }

  function handleChangeDim(alumnoId: string, dimId: string, value: string) {
    setValoresDim(prev => ({
      ...prev,
      [alumnoId]: { ...(prev[alumnoId] ?? {}), [dimId]: value },
    }))
  }

  function handleObservacion(alumnoId: string, value: string) {
    setObservaciones(prev => ({ ...prev, [alumnoId]: value }))
  }

  function handleExport() {
    const metaRows: string[][] = [
      ['Curso', cursoNombre],
      ['Materia', materiaNombre],
      ['Evaluación', evaluacionNombre],
      ...(periodoNombre ? [['Período', periodoNombre]] : []),
      [],
    ]

    let dataRows: string[][]
    if (hasDims) {
      dataRows = [
        ['Alumno', ...dimensiones.map(d => d.nombre)],
        ...sortedAlumnos.map(a => [
          displayNombre(a),
          ...dimensiones.map(dim => {
            const v = valoresDim[a.id]?.[dim.id] ?? ''
            return v.toUpperCase() === 'A' ? 'Ausente' : (v || '—')
          }),
        ]),
      ]
    } else {
      dataRows = [
        ['Alumno', 'Nota', 'Observación'],
        ...sortedAlumnos.map(a => [
          displayNombre(a),
          (valores[a.id] ?? '').toUpperCase() === 'A' ? 'Ausente' : (valores[a.id] || '—'),
          (valores[a.id] ?? '').toUpperCase() === 'A' ? '' : (observaciones[a.id] ?? ''),
        ]),
      ]
    }

    const ws = XLSX.utils.aoa_to_sheet([...metaRows, ...dataRows])
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Notas')
    XLSX.writeFile(wb, `${cursoNombre} - ${materiaNombre} - ${evaluacionNombre}.xlsx`)
  }

  async function handleSave() {
    let notas: Array<{ alumno_id: string; dimension_id?: string | null; valor_numerico: number | null; valor_literal: string | null; observacion?: string }>

    if (hasDims) {
      notas = alumnos.flatMap(a => {
        const obs = observaciones[a.id]?.trim()
        return dimensiones.map(dim => {
          const raw = (valoresDim[a.id]?.[dim.id] ?? '').trim()
          if (raw.toUpperCase() === 'A') {
            return { alumno_id: a.id, dimension_id: dim.id, valor_numerico: null as number | null, valor_literal: 'A' as string | null }
          }
          if (dim.tipo === 'conceptual') {
            return {
              alumno_id: a.id,
              dimension_id: dim.id,
              valor_numerico: null as number | null,
              valor_literal: (raw || null) as string | null,
              ...(obs ? { observacion: obs } : {}),
            }
          }
          const num = raw !== '' ? parseFloat(raw) : null
          return {
            alumno_id: a.id,
            dimension_id: dim.id,
            valor_numerico: num as number | null,
            valor_literal: null as string | null,
            ...(obs ? { observacion: obs } : {}),
          }
        })
      })
    } else {
      notas = alumnos.map(a => {
        const raw = (valores[a.id] ?? '').trim()
        if (raw.toUpperCase() === 'A') {
          return { alumno_id: a.id, valor_numerico: null, valor_literal: 'A' }
        }
        const obs = observaciones[a.id]?.trim()
        if (esConcepto) {
          return { alumno_id: a.id, valor_numerico: null, valor_literal: raw || null, ...(obs ? { observacion: obs } : {}) }
        }
        const num = raw !== '' ? parseFloat(raw) : null
        return { alumno_id: a.id, valor_numerico: num, valor_literal: null, ...(obs ? { observacion: obs } : {}) }
      })
    }

    // Client-side scale validation
    if (escalaMin !== null && escalaMin !== undefined && escalaMax !== null && escalaMax !== undefined) {
      const fueraDeEscala = notas.find(n => n.valor_numerico !== null && (n.valor_numerico < escalaMin! || n.valor_numerico > escalaMax!))
      if (fueraDeEscala) {
        toast.error(`Nota ${fueraDeEscala.valor_numerico} fuera de escala (${escalaMin}–${escalaMax})`)
        return
      }
    }

    setSaving(true)
    try {
      const res = await fetch(`/api/v1/notas/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ evaluacion_id: evaluacionId, notas }),
      })

      if (res.ok) {
        const data = await res.json()
        toast.success(`${data.data.upserted} notas guardadas`)
      } else {
        const err = await res.json().catch(() => ({}))
        toast.error(err?.error?.message ?? 'Error al guardar')
      }
    } finally {
      setSaving(false)
    }
  }

  function isFallado(valor: string, dimTipo?: string): boolean {
    if (!valor) return false
    if (valor.toUpperCase() === 'A') return true
    const isConc = esConcepto || dimTipo === 'conceptual'
    if (isConc && hasConceptoAprobacion) {
      return isAprobadoConceptual(valor, escalaConc, conceptoAprobacion!) === false
    }
    if (notaAprobacion !== null) {
      const num = parseFloat(valor)
      return Number.isFinite(num) && num < notaAprobacion
    }
    return false
  }

  const countBelowThreshold = !hasDims
    ? alumnos.filter(a => isFallado(valores[a.id] ?? '')).length
    : alumnos.filter(a =>
        dimensiones.some(dim => isFallado(valoresDim[a.id]?.[dim.id] ?? '', dim.tipo))
      ).length

  async function handleGenerar() {
    setGenerando(true)
    const res = await fetch(`/api/v1/evaluaciones/${evaluacionId}/recuperatorio`, { method: 'POST' })
    const json = await res.json()
    setGenerando(false)
    if (res.ok) {
      toast.success('Recuperatorio generado')
      router.refresh()
    } else {
      toast.error(json.error?.message ?? 'Error al generar recuperatorio')
    }
  }

  const inputMin = escalaMin !== null && escalaMin !== undefined ? escalaMin : 0
  const inputMax = escalaMax !== null && escalaMax !== undefined ? escalaMax : 10

  return (
    <div className="flex flex-col gap-4">
      {isCerrado && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Período cerrado — las notas no se pueden editar.
        </div>
      )}
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <button
                  className="flex items-center font-medium"
                  onClick={() => setSortDir(d => d === 'asc' ? 'desc' : 'asc')}
                >
                  Alumno
                  <SortIcon active dir={sortDir} />
                </button>
              </TableHead>
              {hasDims ? (
                dimensiones.map(dim => (
                  <TableHead key={dim.id} className="w-36">{dim.nombre}</TableHead>
                ))
              ) : (
                <>
                  <TableHead className="w-32">Nota</TableHead>
                  <TableHead>Observación</TableHead>
                  {(notaAprobacion !== null || hasConceptoAprobacion) && <TableHead className="w-28">Resultado</TableHead>}
                </>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedAlumnos.map(alumno => (
              <TableRow key={alumno.id}>
                <TableCell className="font-medium">{displayNombre(alumno)}</TableCell>
                {hasDims ? (
                  dimensiones.map(dim => {
                    const dimEligible = !eligibles || eligibles.get(alumno.id)?.has(dim.id)
                    const dimVal = valoresDim[alumno.id]?.[dim.id] ?? ''
                    const isAusenteDim = dimVal.toUpperCase() === 'A'
                    const GREEN = 'border-green-300 bg-green-50 dark:bg-green-950/30 dark:border-green-700'
                    const RED   = 'border-red-300 bg-red-50 dark:bg-red-950/30 dark:border-red-700'
                    let inputStatusClass = ''
                    if (dimEligible && dimVal && !isAusenteDim) {
                      if (dim.tipo === 'conceptual' && hasConceptoAprobacion) {
                        const ap = isAprobadoConceptual(dimVal, escalaConc, conceptoAprobacion!)
                        if (ap !== null) inputStatusClass = ap ? GREEN : RED
                      } else if (notaAprobacion != null) {
                        const cellVal = parseFloat(dimVal)
                        if (Number.isFinite(cellVal)) inputStatusClass = cellVal >= notaAprobacion ? GREEN : RED
                      }
                    }
                    return (
                      <TableCell key={dim.id}>
                        {!dimEligible ? (
                          <span className="text-xs text-muted-foreground/50">—</span>
                        ) : dim.tipo === 'conceptual' ? (
                          <Select
                            value={dimVal}
                            onValueChange={v => handleChangeDim(alumno.id, dim.id, v ?? '')}
                            disabled={!!isCerrado}
                          >
                            <SelectTrigger className="w-28 h-8 text-xs">
                              <SelectValue placeholder="—" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="A">Ausente</SelectItem>
                              {VALORES_CONCEPTUALES.map(v => (
                                <SelectItem key={v.codigo} value={v.codigo}>{v.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input
                            type="text"
                            placeholder="—"
                            value={dimVal}
                            disabled={!!isCerrado}
                            onChange={e => handleChangeDim(alumno.id, dim.id, e.target.value.toUpperCase() === 'A' ? 'A' : e.target.value)}
                            className={`w-20 ${isAusenteDim ? 'text-orange-600 font-bold text-center' : ''} ${inputStatusClass} disabled:border-transparent disabled:bg-transparent disabled:opacity-100 disabled:shadow-none disabled:cursor-default disabled:text-foreground`}
                          />
                        )}
                      </TableCell>
                    )
                  })
                ) : (
                  <>
                    <TableCell>
                      {(() => {
                        const sv = valores[alumno.id] ?? ''
                        const isAusente = sv.toUpperCase() === 'A'
                        const GREEN = 'border-green-300 bg-green-50 dark:bg-green-950/30 dark:border-green-700'
                        const RED   = 'border-red-300 bg-red-50 dark:bg-red-950/30 dark:border-red-700'
                        let sc = ''
                        if (sv && !isAusente) {
                          if (esConcepto && hasConceptoAprobacion) {
                            const ap = isAprobadoConceptual(sv, escalaConc, conceptoAprobacion!)
                            if (ap !== null) sc = ap ? GREEN : RED
                          } else if (notaAprobacion !== null) {
                            const sn = parseFloat(sv)
                            if (Number.isFinite(sn)) sc = sn >= notaAprobacion ? GREEN : RED
                          }
                        }
                        const valoresConceptuales = escalaConc.length > 0 ? escalaConc : [...VALORES_CONCEPTUALES]
                        if (esConcepto) {
                          return (
                            <Select
                              value={sv}
                              onValueChange={v => handleChange(alumno.id, v ?? '')}
                              disabled={!!isCerrado}
                            >
                              <SelectTrigger className={`w-36 h-8 text-xs ${sc}`}>
                                <SelectValue placeholder="—" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="A">Ausente</SelectItem>
                                {valoresConceptuales.map(v => (
                                  <SelectItem key={v.codigo} value={v.codigo}>{v.label}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )
                        }
                        return (
                          <Input
                            type="text"
                            placeholder="—"
                            value={sv}
                            disabled={!!isCerrado}
                            onChange={e => handleChange(alumno.id, e.target.value.toUpperCase() === 'A' ? 'A' : e.target.value)}
                            className={`w-24 ${isAusente ? 'text-orange-600 font-bold text-center' : ''} ${sc} disabled:border-transparent disabled:bg-transparent disabled:opacity-100 disabled:shadow-none disabled:cursor-default disabled:text-foreground`}
                          />
                        )
                      })()}
                    </TableCell>
                    <TableCell>
                      <Input
                        type="text"
                        placeholder="—"
                        value={observaciones[alumno.id] ?? ''}
                        onChange={e => handleObservacion(alumno.id, e.target.value)}
                        disabled={!!isCerrado || (valores[alumno.id] ?? '').toUpperCase() === 'A'}
                        className="min-w-40 disabled:border-transparent disabled:bg-transparent disabled:opacity-100 disabled:shadow-none disabled:cursor-default disabled:text-foreground"
                      />
                    </TableCell>
                    {(notaAprobacion !== null || hasConceptoAprobacion) && (
                      <TableCell className="text-sm">
                        {(() => {
                          const v = valores[alumno.id] ?? ''
                          if (!v || v.toUpperCase() === 'A') return <span className="text-muted-foreground">—</span>
                          let aprobado: boolean
                          if (esConcepto && hasConceptoAprobacion) {
                            const result = isAprobadoConceptual(v, escalaConc, conceptoAprobacion!)
                            if (result === null) return <span className="text-muted-foreground">—</span>
                            aprobado = result
                          } else {
                            aprobado = parseFloat(v) >= (notaAprobacion ?? Infinity)
                          }
                          return aprobado
                            ? <span className="text-green-600 font-medium">✓ Aprobado</span>
                            : <span className="text-destructive font-medium">✗ Reprobado</span>
                        })()}
                      </TableCell>
                    )}
                  </>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={handleExport}>
          <Download data-icon="inline-start" />
          Exportar
        </Button>
        <Button onClick={handleSave} disabled={saving || isCerrado}>
          {saving ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Save data-icon="inline-start" />}
          {saving ? 'Guardando...' : 'Guardar notas'}
        </Button>
      </div>

      {permiteRecuperatorio && !esRecuperatorio && (!esConcepto || hasConceptoAprobacion) && (
        <div className="flex items-center justify-between rounded-md border p-3 bg-muted/30">
          <p className="text-sm text-muted-foreground">
            {recuperatorioId
              ? `${terminoRecuperatorio} generado.`
              : `${countBelowThreshold} alumno${countBelowThreshold !== 1 ? 's' : ''} por debajo del umbral de aprobación.`}
          </p>
          {recuperatorioId
            ? (
              <Button variant="outline" size="sm" render={<Link href={`/dashboard/${slug}/notas/${recuperatorioId}`} />}>
                Ver {terminoRecuperatorio.toLowerCase()}
              </Button>
            )
            : (
              <Button
                variant="outline"
                size="sm"
                onClick={handleGenerar}
                disabled={generando || countBelowThreshold === 0}
                title={countBelowThreshold === 0 ? 'Sin alumnos desaprobados' : undefined}
              >
                {generando ? 'Generando...' : `Generar ${terminoRecuperatorio.toLowerCase()}`}
              </Button>
            )
          }
        </div>
      )}

      {esRecuperatorio && (!esConcepto || hasConceptoAprobacion) && (
        <p className="text-sm text-muted-foreground">Esta es la instancia de {terminoRecuperatorio.toLowerCase()}.</p>
      )}
    </div>
  )
}
