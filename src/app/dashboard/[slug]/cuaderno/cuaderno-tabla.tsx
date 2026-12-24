'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Save, Loader2, ExternalLink, MessageSquarePlus, CheckCircle2 } from 'lucide-react'
import CuadernoAccionesCol from './cuaderno-acciones-col'

interface Alumno { id: string; nombre: string; apellido: string | null }
interface Dimension { id: string; nombre: string; orden: number }
interface Periodo { id: string; nombre: string; orden: number }

interface Unidad { id: string; nombre: string }

interface EvalRefCol {
  id: string
  nombre: string
  tipo: 'numerica' | 'conceptual'
  periodoId: string | null
  dimensionIds: string[]
  unidadIds: string[]
  dimensiones: Dimension[]
  notasMap: Record<string, string> // `${alumnoId}::${dimId|'__'}` → valor
  compartidaAt: string | null
}

interface EvalLibretaColTabla {
  id: string
  nombre: string
  tipo: string
  periodo_id: string | null
  dimensionIds: string[]
  dimensiones: Dimension[]
  notasMap: Record<string, string>
  recuperatorio: {
    id: string
    nombre: string
    dimensionIds: string[]
    dimensiones: Dimension[]
    notasMap: Record<string, string>
  } | null
}

interface Props {
  alumnos: Alumno[]
  evalRefs: EvalRefCol[]
  materiaId: string
  periodoId: string
  periodoNombre: string
  periodos: Periodo[]
  todasDimensiones: Dimension[]
  todasUnidades: Unidad[]
  closedPeriodoIds?: Set<string>
  evalsLibreta?: EvalLibretaColTabla[]
  notaAprobacion?: number | null
  observacionesMap?: Record<string, string>
  asistenciaMap?: Record<string, number>
  conductaMap?: Record<string, string>
  slug: string
}

const UNIT_COLORS = ['#f97316','#8b5cf6','#14b8a6','#f43f5e','#6366f1','#f59e0b','#10b981']

function notaKey(alumnoId: string, dimId: string | null) {
  return `${alumnoId}::${dimId ?? '__'}`
}

function procesoKey(evalRefId: string, alumnoId: string, dimId: string | null) {
  return `${evalRefId}::${alumnoId}::${dimId ?? '__'}`
}

function displayNombre(a: Alumno) {
  return a.apellido ? `${a.apellido}, ${a.nombre}` : a.nombre
}


export default function CuadernoTabla({
  alumnos,
  evalRefs,
  materiaId,
  periodoId,
  periodoNombre,
  periodos,
  todasDimensiones,
  todasUnidades,
  closedPeriodoIds,
  evalsLibreta,
  notaAprobacion,
  observacionesMap,
  asistenciaMap,
  conductaMap,
  slug,
}: Props) {
  const router = useRouter()
  const isClosed = (periodoId: string | null) => periodoId != null && (closedPeriodoIds?.has(periodoId) ?? false)

  const unitColorMap = useMemo(() => {
    const m: Record<string, string> = {}
    todasUnidades.forEach((u, i) => { m[u.id] = UNIT_COLORS[i % UNIT_COLORS.length] })
    return m
  }, [todasUnidades])

  function getEvalColor(unidadIds: string[]): string | null {
    if (unidadIds.length === 0) return null
    return unitColorMap[unidadIds[0]] ?? null
  }

  const [showProceso, setShowProceso] = useState(true)
  const [showLibreta, setShowLibreta] = useState(true)
  const [showRecuperatorios, setShowRecuperatorios] = useState(true)
  const [showAsistencia, setShowAsistencia] = useState(true)
  const [showConducta, setShowConducta] = useState(true)
  const [showObs, setShowObs] = useState(true)
  const [selectedUnidad, setSelectedUnidad] = useState<string>('todas')

  const evalRefsFiltradas = useMemo(() => {
    if (selectedUnidad === 'todas') return evalRefs
    if (selectedUnidad === 'sin_unidad') return evalRefs.filter(ev => ev.unidadIds.length === 0)
    return evalRefs.filter(ev => ev.unidadIds.includes(selectedUnidad))
  }, [evalRefs, selectedUnidad])

  // Proceso state
  const [valoresProceso, setValoresProceso] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {}
    for (const ev of evalRefs) {
      for (const [k, v] of Object.entries(ev.notasMap)) {
        init[`${ev.id}::${k}`] = v   // key = `${evalRefId}::${alumnoId}::${dimId|'__'}`
      }
    }
    return init
  })
  const [savingProceso, setSavingProceso] = useState(false)
  const [saving, setSaving] = useState(false)

  // Observaciones accordion
  const [expandedAlumnoId, setExpandedAlumnoId] = useState<string | null>(null)
  const [obsTextos, setObsTextos] = useState<Record<string, string>>(() => observacionesMap ?? {})
  const [savingObsId, setSavingObsId] = useState<string | null>(null)
  const periodoCerrado = (closedPeriodoIds?.size ?? 0) > 0

  // Asistencia + Conducta local state
  const [asistenciaLocal, setAsistenciaLocal] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {}
    for (const [id, total] of Object.entries(asistenciaMap ?? {})) {
      if (total > 0) init[id] = total.toString()
    }
    return init
  })
  const [conductaLocal, setConductaLocal] = useState<Record<string, string>>(() => conductaMap ?? {})

  // Libreta state — notasMap keys are `${alumnoId}::${dimId|'__'}`, procesoKey = `${evalId}::${alumnoId}::${dimId|'__'}`
  const [valoresLibreta, setValoresLibreta] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {}
    for (const ev of evalsLibreta ?? []) {
      for (const [k, v] of Object.entries(ev.notasMap)) init[`${ev.id}::${k}`] = v
      if (ev.recuperatorio) {
        for (const [k, v] of Object.entries(ev.recuperatorio.notasMap))
          init[`${ev.recuperatorio.id}::${k}`] = v
      }
    }
    return init
  })

  const procesoColCount = useMemo(() =>
    evalRefsFiltradas.reduce((sum, ev) => sum + (ev.dimensiones.length || 1), 0)
  , [evalRefsFiltradas])

  const sorted = useMemo(() =>
    [...alumnos].sort((a, b) => {
      const ak = `${a.apellido ?? ''}\x00${a.nombre}`.toLowerCase()
      const bk = `${b.apellido ?? ''}\x00${b.nombre}`.toLowerCase()
      return ak.localeCompare(bk, 'es')
    }), [alumnos])

  // Dims where every student approved the parent eval → R column hidden
  const allApprovedDims = useMemo(() => {
    const result = new Set<string>()
    if (notaAprobacion == null) return result
    for (const ev of evalsLibreta ?? []) {
      if (!ev.recuperatorio) continue
      const mainDims = ev.dimensiones.length > 0 ? ev.dimensiones : [null as null]
      for (const dim of mainDims) {
        const allOk = sorted.length > 0 && sorted.every(alumno => {
          const k = procesoKey(ev.id, alumno.id, dim?.id ?? null)
          const nota = parseFloat(valoresLibreta[k] ?? ev.notasMap[notaKey(alumno.id, dim?.id ?? null)] ?? '')
          return Number.isFinite(nota) && nota >= notaAprobacion!
        })
        if (allOk) result.add(`${ev.id}::${dim?.id ?? '__'}`)
      }
    }
    return result
  }, [evalsLibreta, sorted, valoresLibreta, notaAprobacion])

  const libretaColCount = useMemo(() =>
    (evalsLibreta ?? []).reduce((sum, ev) => {
      const mainCols = ev.dimensiones.length > 0 ? ev.dimensiones.length : 1
      if (!ev.recuperatorio || !showRecuperatorios) return sum + mainCols
      const mainDims = ev.dimensiones.length > 0 ? ev.dimensiones : [null as null]
      const visibleR = mainDims.filter(dim => !allApprovedDims.has(`${ev.id}::${dim?.id ?? '__'}`)).length
      return sum + mainCols + visibleR
    }, 0)
  , [evalsLibreta, showRecuperatorios, allApprovedDims])

  function shouldShowRCol(ev: EvalLibretaColTabla, dim: { id: string } | null): boolean {
    if (!showRecuperatorios || !ev.recuperatorio) return false
    return !allApprovedDims.has(`${ev.id}::${dim?.id ?? '__'}`)
  }

  const totalColCount = useMemo(() => {
    let n = 1 // alumno
    if (showLibreta && (evalsLibreta ?? []).length > 0) n += libretaColCount
    if (showProceso && evalRefsFiltradas.length > 0) n += procesoColCount
    if (asistenciaMap !== undefined && showAsistencia) n += 1
    if (conductaMap !== undefined && showConducta) n += 1
    if (observacionesMap !== undefined && showObs) n += 1
    return n
  }, [showLibreta, evalsLibreta, libretaColCount, showProceso, evalRefsFiltradas, procesoColCount, asistenciaMap, showAsistencia, conductaMap, showConducta, observacionesMap, showObs])

  async function handleSaveObs(alumnoId: string, eliminar = false) {
    setSavingObsId(alumnoId)
    const texto = eliminar ? '' : (obsTextos[alumnoId] ?? '').trim()
    const res = await fetch('/api/v1/observaciones-boletin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ alumno_id: alumnoId, periodo_id: periodoId, texto }),
    })
    setSavingObsId(null)
    if (res.ok) {
      if (texto === '') {
        setObsTextos(prev => { const n = { ...prev }; delete n[alumnoId]; return n })
        setExpandedAlumnoId(null)
      } else {
        setObsTextos(prev => ({ ...prev, [alumnoId]: texto }))
      }
      toast.success(eliminar ? 'Observación eliminada' : 'Observación guardada')
      router.refresh()
    } else {
      toast.error('Error al guardar')
    }
  }

  async function handleSaveProceso(): Promise<{ errors: number; errorMessage?: string }> {
    setSavingProceso(true)
    let errorCount = 0
    let errorMessage: string | undefined
    for (const ev of evalRefs) {
      const notas = alumnos.flatMap(a => {
        const cols = ev.dimensiones.length > 0 ? ev.dimensiones : [null as null]
        return cols.map(dim => {
          const val = valoresProceso[procesoKey(ev.id, a.id, dim?.id ?? null)]?.trim() ?? ''
          const num = parseFloat(val)
          return {
            alumno_id: a.id,
            dimension_id: dim?.id ?? null,
            valor_numerico: ev.tipo === 'numerica' && Number.isFinite(num) ? num : null,
            valor_literal: ev.tipo === 'conceptual' && val ? val : null,
          }
        })
      }).filter(n => n.valor_numerico !== null || n.valor_literal !== null)
      if (notas.length === 0) continue
      const res = await fetch('/api/v1/notas-referencia/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ evaluacion_ref_id: ev.id, notas }),
      })
      if (!res.ok) {
        errorCount++
        if (!errorMessage) {
          const data = await res.json().catch(() => null)
          errorMessage = data?.error ?? data?.message ?? undefined
        }
      }
    }
    setSavingProceso(false)
    return { errors: errorCount, errorMessage }
  }

  async function handleSaveLibreta(): Promise<{ errors: number; errorMessage?: string }> {
    const evs = evalsLibreta ?? []
    if (evs.length === 0) return { errors: 0 }

    // Build list of all evals to save (primaries + recuperatorios)
    const allToSave = evs.flatMap(ev => [
      ev,
      ...(ev.recuperatorio ? [ev.recuperatorio] : []),
    ])

    let errors = 0
    let errorMessage: string | undefined
    await Promise.allSettled(
      allToSave.map(async ev => {
        const cols = ev.dimensiones.length > 0 ? ev.dimensiones : [null as null]
        const notas = alumnos.flatMap(a =>
          cols.map(dim => {
            const k = procesoKey(ev.id, a.id, dim?.id ?? null)
            const raw = (valoresLibreta[k] ?? '').trim()
            if (raw === '') return null
            const isAusente = raw.toLowerCase() === 'a'
            return {
              alumno_id: a.id,
              dimension_id: dim?.id ?? null,
              valor_numerico: isAusente ? null : (isNaN(parseFloat(raw)) ? null : parseFloat(raw)),
              valor_literal: isAusente ? 'A' : null,
            }
          }).filter((n): n is NonNullable<typeof n> => n !== null)
        )
        if (notas.length === 0) return

        const res = await fetch('/api/v1/notas/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ evaluacion_id: ev.id, notas }),
        })
        if (!res.ok) {
          errors++
          if (!errorMessage) {
            const data = await res.json().catch(() => null)
            errorMessage = data?.error?.message ?? data?.message ?? undefined
          }
        }
      })
    )
    return { errors, errorMessage }
  }

  async function handleSaveAsistencia(): Promise<{ errors: number }> {
    if (asistenciaMap === undefined) return { errors: 0 }
    const registros = alumnos
      .map(a => ({ alumno_id: a.id, inasistencias: parseInt(asistenciaLocal[a.id] || '0', 10) }))
      .filter(r => !isNaN(r.inasistencias))
    if (registros.length === 0) return { errors: 0 }
    const res = await fetch(`/api/v1/materias/${materiaId}/asistencia`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ periodo_id: periodoId, registros }),
    })
    return { errors: res.ok ? 0 : 1 }
  }

  async function handleSaveConducta(): Promise<{ errors: number }> {
    if (conductaMap === undefined) return { errors: 0 }
    const conductas = alumnos.map(a => ({ alumno_id: a.id, valor: (conductaLocal[a.id] ?? '').trim() }))
    if (conductas.length === 0) return { errors: 0 }
    const res = await fetch('/api/v1/conducta-boletin/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ periodo_id: periodoId, conductas }),
    })
    return { errors: res.ok ? 0 : 1 }
  }

  async function handleSaveAll() {
    setSaving(true)
    const [libreraResult, procesoResult, asistenciaResult, conductaResult] = await Promise.all([
      handleSaveLibreta(),
      handleSaveProceso(),
      handleSaveAsistencia(),
      handleSaveConducta(),
    ])
    setSaving(false)

    const total = libreraResult.errors + procesoResult.errors + asistenciaResult.errors + conductaResult.errors
    if (total > 0) {
      const msg = libreraResult.errorMessage ?? procesoResult.errorMessage
      toast.error(msg ? `Error al guardar: ${msg}` : `${total} error(es) al guardar`)
    } else {
      toast.success('Notas guardadas')
    }
    router.refresh()
  }

  if (alumnos.length === 0) {
    return <p className="text-sm text-muted-foreground py-8 text-center">Sin alumnos inscriptos en este curso.</p>
  }

  return (
    <div className="flex flex-col gap-4 min-w-0">
      {/* Combined filter + toggle chips */}
      <div className="flex items-center gap-2 flex-wrap">
        {todasUnidades.length > 0 && (
          <>
            <span className="text-xs text-muted-foreground shrink-0">Unidad:</span>
            <button
              onClick={() => setSelectedUnidad('todas')}
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors ${selectedUnidad === 'todas' ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}
            >
              Todas
            </button>
            {todasUnidades.map((u, i) => {
              const color = UNIT_COLORS[i % UNIT_COLORS.length]
              const active = selectedUnidad === u.id
              return (
                <button
                  key={u.id}
                  onClick={() => setSelectedUnidad(u.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors ${active ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}
                >
                  <span className="size-2 rounded-full shrink-0" style={{ backgroundColor: active ? 'currentColor' : color }} />
                  {u.nombre}
                </button>
              )
            })}
            <button
              onClick={() => setSelectedUnidad('sin_unidad')}
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors ${selectedUnidad === 'sin_unidad' ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}
            >
              Sin unidad
            </button>
            <span className="w-px h-4 bg-border shrink-0 mx-1" />
          </>
        )}
        <span className="text-xs text-muted-foreground shrink-0">Ver:</span>
        {(evalsLibreta ?? []).length > 0 && (
          <button
            onClick={() => setShowLibreta(v => !v)}
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              showLibreta ? 'bg-primary text-primary-foreground border-primary' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Libreta ({(evalsLibreta ?? []).length})
          </button>
        )}
        {showLibreta && (evalsLibreta ?? []).some(ev => ev.recuperatorio) && (
          <button
            onClick={() => setShowRecuperatorios(v => !v)}
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              showRecuperatorios ? 'bg-accent border-primary/60 text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            +R
          </button>
        )}
        {evalRefs.length > 0 && (
          <button
            onClick={() => setShowProceso(v => !v)}
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              showProceso ? 'bg-primary text-primary-foreground border-primary' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Referencia ({evalRefsFiltradas.length})
          </button>
        )}
        {(asistenciaMap !== undefined || conductaMap !== undefined || observacionesMap !== undefined) && (
          <span className="w-px h-4 bg-border shrink-0 mx-1" />
        )}
        {asistenciaMap !== undefined && (
          <button
            onClick={() => setShowAsistencia(v => !v)}
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              showAsistencia ? 'bg-accent border-primary/60 text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Inasist.
          </button>
        )}
        {conductaMap !== undefined && (
          <button
            onClick={() => setShowConducta(v => !v)}
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              showConducta ? 'bg-accent border-primary/60 text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Conducta
          </button>
        )}
        {observacionesMap !== undefined && (
          <button
            onClick={() => setShowObs(v => !v)}
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              showObs ? 'bg-accent border-primary/60 text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Obs.
          </button>
        )}
      </div>

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm border-collapse">
          <thead>
            {/* Row 1: group labels */}
            <tr className="border-b bg-muted/20">
              <th className="min-w-44 sticky left-0 bg-muted" />
              {showProceso && evalRefsFiltradas.length > 0 && (
                <th colSpan={procesoColCount} className="text-xs font-semibold text-muted-foreground px-2 py-1 text-left border-b">
                  Referencia
                </th>
              )}
              {showLibreta && (evalsLibreta ?? []).length > 0 && (
                <th colSpan={libretaColCount} className={`text-xs font-semibold text-sky-700 bg-sky-50/50 px-2 py-1 text-left border-b ${showProceso && evalRefsFiltradas.length > 0 ? 'border-l-4 border-sky-200/80' : ''}`}>
                  Libreta {(evalsLibreta ?? []).length > 0 && (evalsLibreta ?? []).every(ev => isClosed(ev.periodo_id)) && <span className="ml-1 text-[10px] font-normal text-amber-600">(período cerrado)</span>}
                </th>
              )}
              {asistenciaMap !== undefined && showAsistencia && <th className="border-l" />}
              {conductaMap !== undefined && showConducta && <th className="border-l" />}
              {observacionesMap !== undefined && showObs && <th className="border-l" />}
            </tr>

            {/* Row 2: eval names (with colSpan over their dims) */}
            <tr className="border-b bg-muted/25">
              <th rowSpan={2} className="text-left px-3 py-2 font-medium text-xs text-muted-foreground min-w-44 sticky left-0 bg-muted border-r align-bottom">
                Alumno
              </th>

              {/* Referencia eval names */}
              {showProceso && evalRefsFiltradas.map((ev, evIdx) => {
                const colSpan = ev.dimensiones.length > 0 ? ev.dimensiones.length : 1
                const evalColor = getEvalColor(ev.unidadIds)
                return (
                  <th key={`proc-ev::${ev.id}`}
                      colSpan={colSpan}
                      style={evalColor ? { borderTop: `3px solid ${evalColor}` } : undefined}
                      className={`group text-center px-2 py-1.5 text-xs font-semibold text-muted-foreground ${evIdx > 0 ? 'border-l-2 border-border/50' : ''}`}>
                    <div className="flex items-center justify-center gap-0.5">
                      {ev.compartidaAt && <CheckCircle2 className="size-2.5 text-emerald-500 shrink-0" />}
                      <span className="truncate max-w-24">{ev.nombre}</span>
                      <CuadernoAccionesCol
                        evalRef={{ id: ev.id, nombre: ev.nombre, tipo: ev.tipo, periodoId: ev.periodoId, dimensionIds: ev.dimensionIds, unidadIds: ev.unidadIds, compartidaAt: ev.compartidaAt }}
                        periodos={periodos}
                        dimensiones={todasDimensiones}
                        unidades={todasUnidades}
                        totalAlumnos={alumnos.length}
                        alumnosConNota={alumnos.filter(a => {
                          const cols = ev.dimensiones.length > 0 ? ev.dimensiones : [null as null]
                          return cols.some(dim => {
                            const v = ev.notasMap[notaKey(a.id, dim?.id ?? null)]
                            return v !== undefined && v !== ''
                          })
                        }).length}
                      />
                    </div>
                  </th>
                )
              })}

              {/* Libreta eval names */}
              {showLibreta && (evalsLibreta ?? []).map((ev, evIdx) => {
                const mainCols = ev.dimensiones.length > 0 ? ev.dimensiones.length : 1
                const mainDims = ev.dimensiones.length > 0 ? ev.dimensiones : [null as null]
                const visibleRecupCols = ev.recuperatorio
                  ? mainDims.filter(dim => shouldShowRCol(ev, dim)).length
                  : 0
                const totalSpan = mainCols + visibleRecupCols
                const drillUrl = `/dashboard/${slug}/notas/${ev.id}?from=cuaderno&materia_id=${materiaId}&periodo_id=${periodoId}`
                return (
                  <th key={`lib-ev::${ev.id}`}
                      colSpan={totalSpan}
                      className={`group text-center px-2 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50/40 ${evIdx === 0 ? (showProceso && evalRefsFiltradas.length > 0 ? 'border-l-4 border-sky-200/80' : '') : 'border-l-2 border-border/50'}`}>
                    <div className="flex items-center justify-center gap-0.5">
                      <span className="truncate max-w-24 font-bold">{ev.nombre}</span>
                      <Link href={drillUrl} className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                        <ExternalLink className="size-3" />
                      </Link>
                      {visibleRecupCols > 0 && (
                        <span className="ml-1 text-[10px] font-normal text-sky-400/70 italic">+R</span>
                      )}
                    </div>
                  </th>
                )
              })}

              {asistenciaMap !== undefined && showAsistencia && (
                <th rowSpan={2} className="text-center px-2 py-2 font-medium text-xs text-muted-foreground min-w-14 border-l align-middle whitespace-nowrap">
                  Inasist.
                </th>
              )}
              {conductaMap !== undefined && showConducta && (
                <th rowSpan={2} className="text-center px-2 py-2 font-medium text-xs text-muted-foreground min-w-16 border-l align-middle whitespace-nowrap">
                  Conducta
                </th>
              )}
              {observacionesMap !== undefined && showObs && (
                <th rowSpan={2} className="text-center px-2 py-2 font-medium text-xs text-muted-foreground min-w-24 border-l align-middle">
                  Obs.
                </th>
              )}
            </tr>

            {/* Row 3: dimension names */}
            <tr className="border-b bg-muted/10">
              {/* Alumno spanned from Row 2 */}

              {/* Referencia dim names */}
              {showProceso && evalRefsFiltradas.map((ev, evIdx) => {
                const cols = ev.dimensiones.length > 0 ? ev.dimensiones : [null as null]
                return cols.map((dim, dimIdx) => (
                  <th key={`proc-dim::${ev.id}::${dim?.id ?? '__'}`}
                      className={`text-center px-2 py-1 text-[10px] font-normal text-muted-foreground/70 ${dimIdx === 0 && evIdx > 0 ? 'border-l-2 border-border/50' : ''}`}>
                    {dim?.nombre ?? ''}
                  </th>
                ))
              })}

              {/* Libreta dim names — interleaved dim | R | dim | R */}
              {showLibreta && (evalsLibreta ?? []).map((ev, evIdx) => {
                const cols = ev.dimensiones.length > 0 ? ev.dimensiones : [null as null]
                const rCols = ev.recuperatorio
                  ? (ev.recuperatorio.dimensiones.length > 0 ? ev.recuperatorio.dimensiones : [null as null])
                  : null
                return cols.flatMap((dim, dimIdx) => {
                  const dimCell = (
                    <th key={`lib-dim::${ev.id}::${dim?.id ?? '__'}`}
                        className={`text-center px-2 py-1 text-[10px] font-normal text-sky-600/80 bg-sky-50/20 ${dimIdx === 0 ? (evIdx === 0 ? (showProceso && evalRefsFiltradas.length > 0 ? 'border-l-4 border-sky-200/80' : '') : 'border-l-2 border-border/50') : ''}`}>
                      {dim?.nombre ?? ''}
                    </th>
                  )
                  if (!rCols || !shouldShowRCol(ev, dim)) return [dimCell]
                  const rDim = rCols[dimIdx]
                  const rCell = (
                    <th key={`lib-rdim::${ev.recuperatorio!.id}::${rDim?.id ?? dimIdx}`}
                        className="text-center px-1 py-1 text-[10px] font-normal text-sky-400/60 bg-sky-50/10 border-l border-border/20">
                      R
                    </th>
                  )
                  return [dimCell, rCell]
                })
              })}
              {/* Prom + Libreta spanned from Row 2 */}
            </tr>
          </thead>
          <tbody>
            {sorted.map((alumno, idx) => {
const row = (
                <tr key={alumno.id} className={idx % 2 === 0 ? '' : 'bg-muted/10'}>
                  <td className="px-3 py-1.5 font-medium sticky left-0 bg-background border-r">
                    {displayNombre(alumno)}
                  </td>

                  {/* Proceso/Referencia cells */}
                  {showProceso && evalRefsFiltradas.map((ev, evIdx) => {
                    const cols = ev.dimensiones.length > 0 ? ev.dimensiones : [null as null]
                    return cols.map((dim, dimIdx) => {
                      const pv = parseFloat(valoresProceso[procesoKey(ev.id, alumno.id, dim?.id ?? null)] ?? '')
                      const procBg = ev.tipo === 'numerica' && notaAprobacion != null && Number.isFinite(pv)
                        ? pv >= notaAprobacion ? 'bg-emerald-50/50 dark:bg-emerald-950/20' : 'bg-red-50/40 dark:bg-red-950/20'
                        : ''
                      return (
                        <td key={`${ev.id}::${dim?.id ?? '__'}`} className={`px-2 py-1 text-center ${dimIdx === 0 && evIdx > 0 ? 'border-l-2 border-border/30' : ''}`}>
                          <Input
                            value={valoresProceso[procesoKey(ev.id, alumno.id, dim?.id ?? null)] ?? ''}
                            onChange={e => setValoresProceso(prev => ({
                              ...prev,
                              [procesoKey(ev.id, alumno.id, dim?.id ?? null)]: e.target.value
                            }))}
                            disabled={isClosed(ev.periodoId)}
                            className={`h-7 w-20 text-sm text-center mx-auto ${procBg} disabled:border-transparent disabled:bg-transparent disabled:opacity-100 disabled:shadow-none disabled:cursor-default disabled:text-foreground`}
                            placeholder="—"
                          />
                        </td>
                      )
                    })
                  })}

                  {/* Libreta cells — interleaved dim | R | dim | R */}
                  {showLibreta && (evalsLibreta ?? []).map((ev, evIdx) => {
                    const cols = ev.dimensiones.length > 0 ? ev.dimensiones : [null as null]
                    const rCols = ev.recuperatorio
                      ? (ev.recuperatorio.dimensiones.length > 0 ? ev.recuperatorio.dimensiones : [null as null])
                      : null
                    return cols.flatMap((dim, dimIdx) => {
                      const k = procesoKey(ev.id, alumno.id, dim?.id ?? null)
                      const rawVal = parseFloat(valoresLibreta[k] ?? ev.notasMap[notaKey(alumno.id, dim?.id ?? null)] ?? '')
                      const mainBg = notaAprobacion != null && Number.isFinite(rawVal)
                        ? rawVal >= notaAprobacion ? 'bg-emerald-50/50 dark:bg-emerald-950/20' : 'bg-red-50/40 dark:bg-red-950/20'
                        : 'bg-sky-50/20'
                      const mainCell = (
                        <td key={`lib::${k}`} className={`px-1 py-1 ${dimIdx === 0 ? (evIdx === 0 ? (showProceso && evalRefsFiltradas.length > 0 ? 'border-l-4 border-sky-200/80' : '') : 'border-l-2 border-border/30') : ''}`}>
                          <Input
                            value={valoresLibreta[k] ?? ''}
                            onChange={e => setValoresLibreta(prev => ({ ...prev, [k]: e.target.value }))}
                            disabled={isClosed(ev.periodo_id)}
                            className={`h-7 w-16 text-center text-xs p-1 font-semibold ${mainBg} disabled:border-transparent disabled:bg-transparent disabled:opacity-100 disabled:shadow-none disabled:cursor-default disabled:text-foreground`}
                            placeholder="—"
                          />
                        </td>
                      )
                      if (!rCols || !shouldShowRCol(ev, dim)) return [mainCell]
                      const rDim = rCols[dimIdx]
                      const rk = procesoKey(ev.recuperatorio!.id, alumno.id, rDim?.id ?? null)
                      const parentNota = parseFloat(valoresLibreta[k] ?? ev.notasMap[notaKey(alumno.id, dim?.id ?? null)] ?? '')
                      const dimApproved = notaAprobacion != null && !isNaN(parentNota) && parentNota >= notaAprobacion
                      const recupRaw = parseFloat(valoresLibreta[rk] ?? ev.recuperatorio!.notasMap[notaKey(alumno.id, rDim?.id ?? null)] ?? '')
                      const recupBg = !dimApproved && notaAprobacion != null && Number.isFinite(recupRaw)
                        ? recupRaw >= notaAprobacion ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : 'bg-red-50/30 dark:bg-red-950/20'
                        : 'bg-sky-50/10'
                      const recupCell = (
                        <td key={`lib::recup::${rk}`} className="px-1 py-1 border-l border-border/20">
                          {dimApproved ? (
                            <span className="flex h-7 w-14 items-center justify-center text-xs text-muted-foreground/40">—</span>
                          ) : (
                            <Input
                              value={valoresLibreta[rk] ?? ''}
                              onChange={e => setValoresLibreta(prev => ({ ...prev, [rk]: e.target.value }))}
                              disabled={isClosed(ev.periodo_id)}
                              className={`h-7 w-14 text-center text-xs p-1 font-semibold ${recupBg} disabled:border-transparent disabled:bg-transparent disabled:opacity-100 disabled:shadow-none disabled:cursor-default disabled:text-foreground`}
                              placeholder="—"
                            />
                          )}
                        </td>
                      )
                      return [mainCell, recupCell]
                    })
                  })}

                  {/* Asistencia cell */}
                  {asistenciaMap !== undefined && showAsistencia && (
                    <td className="px-1 py-1 border-l text-center">
                      <Input
                        type="number"
                        min={0}
                        value={asistenciaLocal[alumno.id] ?? ''}
                        onChange={e => setAsistenciaLocal(prev => ({ ...prev, [alumno.id]: e.target.value }))}
                        disabled={periodoCerrado}
                        className="h-7 w-14 text-center text-xs p-1 disabled:border-transparent disabled:bg-transparent disabled:opacity-100 disabled:shadow-none disabled:cursor-default disabled:text-foreground"
                        placeholder="0"
                      />
                    </td>
                  )}

                  {/* Conducta cell */}
                  {conductaMap !== undefined && showConducta && (
                    <td className="px-1 py-1 border-l text-center">
                      <Input
                        value={conductaLocal[alumno.id] ?? ''}
                        onChange={e => setConductaLocal(prev => ({ ...prev, [alumno.id]: e.target.value }))}
                        disabled={periodoCerrado}
                        className="h-7 w-16 text-center text-xs p-1 disabled:border-transparent disabled:bg-transparent disabled:opacity-100 disabled:shadow-none disabled:cursor-default disabled:text-foreground"
                        placeholder="—"
                      />
                    </td>
                  )}

                  {/* Obs cell */}
                  {observacionesMap !== undefined && showObs && (
                    <td
                      className={`px-2 py-1 border-l ${periodoCerrado ? 'cursor-default' : 'cursor-pointer hover:bg-muted/30 transition-colors'}`}
                      onClick={() => { if (!periodoCerrado) setExpandedAlumnoId(expandedAlumnoId === alumno.id ? null : alumno.id) }}
                    >
                      {obsTextos[alumno.id]
                        ? <span className="text-xs text-muted-foreground line-clamp-1 block max-w-[96px]">{obsTextos[alumno.id]}</span>
                        : !periodoCerrado && <MessageSquarePlus className="size-3.5 text-muted-foreground/30 mx-auto" />
                      }
                    </td>
                  )}
                </tr>
              )

              if (observacionesMap === undefined || !showObs || expandedAlumnoId !== alumno.id || periodoCerrado) return row

              return [row,
                <tr key={`obs-expanded::${alumno.id}`}>
                  <td colSpan={totalColCount} className="p-0 border-b border-border/30">
                    <div
                      className="sticky left-0 flex items-start gap-3 px-4 py-3 bg-muted/10 border-t border-border/20"
                      style={{ width: 'calc(100vw - 4rem)', maxWidth: '100%' }}
                    >
                      <div className="flex flex-col gap-1.5 flex-1 max-w-2xl">
                        <textarea
                          value={obsTextos[alumno.id] ?? ''}
                          onChange={e => {
                            setObsTextos(prev => ({ ...prev, [alumno.id]: e.target.value }))
                            e.target.style.height = 'auto'
                            e.target.style.height = `${e.target.scrollHeight}px`
                          }}
                          onFocus={e => {
                            e.target.style.height = 'auto'
                            e.target.style.height = `${e.target.scrollHeight}px`
                          }}
                          maxLength={1000}
                          rows={1}
                          autoFocus
                          placeholder="Observación del docente para este período..."
                          className="w-full resize-none overflow-hidden rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                          style={{ minHeight: '2.25rem' }}
                        />
                        <span className="text-xs text-muted-foreground tabular-nums text-right">
                          {(obsTextos[alumno.id] ?? '').length}/1000
                        </span>
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => handleSaveObs(alumno.id)} disabled={savingObsId === alumno.id}>
                            {savingObsId === alumno.id
                              ? <><Loader2 data-icon="inline-start" className="animate-spin size-3.5" />Guardando...</>
                              : 'Guardar'
                            }
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setExpandedAlumnoId(null)}>
                            Cerrar
                          </Button>
                          {obsTextos[alumno.id] && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive hover:text-destructive ml-auto"
                              disabled={savingObsId === alumno.id}
                              onClick={() => handleSaveObs(alumno.id, true)}
                            >
                              Eliminar
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                </tr>,
              ]
            })}
          </tbody>
        </table>
      </div>

      {(showProceso || (evalsLibreta ?? []).length > 0) && (
        <div className="flex justify-end">
          <Button onClick={handleSaveAll} disabled={saving || ((closedPeriodoIds?.size ?? 0) > 0 && (evalsLibreta ?? []).every(ev => isClosed(ev.periodo_id)) && evalRefs.every(ev => isClosed(ev.periodoId)))} size="sm">
            {saving
              ? <><Loader2 data-icon="inline-start" className="animate-spin size-3.5" />Guardando...</>
              : <><Save data-icon="inline-start" className="size-3.5" />Guardar notas</>
            }
          </Button>
        </div>
      )}
    </div>
  )
}
