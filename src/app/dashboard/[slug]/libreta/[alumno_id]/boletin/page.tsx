import { requireSession, isSuperadmin, hasAnyRole, hasRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { ArrowLeft } from 'lucide-react'
import PrintButton from './print-button'
import ObservacionEditor from './observacion-editor'
import FirmasSection from './firmas-section'
import { labelFromScale, type EscalaConceptualValor } from '@/lib/conceptual'
import { isPublicadoParaCurso, PeriodoCierreOverride } from '@/lib/cierre-periodo'

type Params = { params: Promise<{ slug: string; alumno_id: string }> }

export default async function BoletinPage({ params }: Params) {
  const { slug, alumno_id } = await params
  const session = await requireSession()

  const supabase = await createClient()
  const { data: inst } = await supabase
    .from('instituciones')
    .select('id, nombre, logo_rectangular_url, director_nombre, director_cargo, escala_conceptual_id')
    .eq('slug', slug)
    .single()

  if (!inst) {
    if (isSuperadmin(session)) redirect('/dashboard/instituciones')
    notFound()
  }
  if (!isSuperadmin(session) && !hasAnyRole(session, inst.id, ['admin', 'docente', 'responsable', 'alumno']))
    redirect('/dashboard')

  const isAlumnoOnly = !isSuperadmin(session) &&
    hasRole(session, inst.id, 'alumno') &&
    !hasAnyRole(session, inst.id, ['admin', 'docente', 'responsable'])

  // Alumno gate: can only view their own boletín
  if (isAlumnoOnly) {
    if (!session.persona_id) redirect(`/dashboard/${slug}`)
    const { data: propioAlumno } = await supabase
      .from('alumnos')
      .select('id')
      .eq('id', alumno_id)
      .eq('persona_id', session.persona_id)
      .maybeSingle()
    if (!propioAlumno) redirect(`/dashboard/${slug}`)
  }

  const isResponsableOnly = !isSuperadmin(session) && !hasRole(session, inst.id, 'admin') && !hasRole(session, inst.id, 'docente') && hasRole(session, inst.id, 'responsable')
  const backHref = isAlumnoOnly
    ? `/dashboard/${slug}`
    : isResponsableOnly ? `/dashboard/${slug}/mis-alumnos` : `/dashboard/${slug}/alumnos`

  const { data: alumno } = await supabase
    .from('alumnos')
    .select('id, nombre, apellido, activo')
    .eq('id', alumno_id)
    .eq('institucion_id', inst.id)
    .single()

  if (!alumno) notFound()

  const { data: notas } = await supabase
    .from('notas')
    .select(`
      id, valor_numerico, valor_literal, observacion, dimension_id,
      materias_dimensiones(id, nombre, peso, orden, tipo),
      evaluaciones(id, nombre, tipo, peso, periodo_id, template_id,
        periodos(nombre, orden, cerrado_at, publicado_at),
        materias(id, materias_catalogo(nombre)),
        evaluaciones_template(id, nombre, tipo, orden)
      )
    `)
    .eq('alumno_id', alumno_id)
    .is('deleted_at', null)

  const { data: asistencias } = await supabase
    .from('asistencia_resumen')
    .select('materia_id, total_clases, inasistencias_justificadas, inasistencias_injustificadas')
    .eq('alumno_id', alumno_id)

  type AsistenciaTotales = {
    total_clases: number
    inasistencias_justificadas: number
    inasistencias_injustificadas: number
  }
  const asistenciaMap = new Map<string, AsistenciaTotales>()
  for (const a of (asistencias ?? [])) {
    if (!a.materia_id) continue
    const existing = asistenciaMap.get(a.materia_id)
    if (existing) {
      existing.total_clases += a.total_clases
      existing.inasistencias_justificadas += a.inasistencias_justificadas
      existing.inasistencias_injustificadas += a.inasistencias_injustificadas
    } else {
      asistenciaMap.set(a.materia_id, {
        total_clases: a.total_clases,
        inasistencias_justificadas: a.inasistencias_justificadas,
        inasistencias_injustificadas: a.inasistencias_injustificadas,
      })
    }
  }

  // ── Types ────────────────────────────────────────────────────────────────
  type Dimension = { id: string; nombre: string; peso: number | null; orden: number; tipo: string }
  type EvalTemplate = { id: string; nombre: string; tipo: string; orden: number }
  type Evaluacion = {
    id: string; nombre: string; tipo: string; peso: number; periodo_id: string | null
    template_id: string | null
    periodos: { nombre: string; orden: number; cerrado_at: string | null; publicado_at: string | null } | null
    materias: { id: string; materias_catalogo: { nombre: string } | null } | null
    evaluaciones_template: EvalTemplate | null
  }
  type NotaRow = NonNullable<typeof notas>[number]
  type NotaWithEv = NotaRow & { _ev: Evaluacion }

  // ── Column schema (from template_id) ────────────────────────────────────
  type TemplateCol = {
    templateId: string
    nombre: string
    orden: number
    tipo: string
    periodoId: string | null
    periodoNombre: string
    periodoOrden: number
  }

  // ── Materia data ─────────────────────────────────────────────────────────
  type MateriaData = {
    nombre: string
    // templateId → dimId|null → nota
    notasMap: Map<string, Map<string | null, NotaWithEv>>
    // definitiva_anual: dimId|null → nota
    definitivaMap: Map<string | null, NotaWithEv>
    dimensions: Map<string, Dimension>
  }

  // Fetch per-curso overrides — use admin client: alumno_inscripciones RLS blocks responsables
  const adminBoletin = createAdminClient()
  const { data: inscripcionActiva } = await adminBoletin
    .from('alumno_inscripciones')
    .select('curso_id')
    .eq('alumno_id', alumno_id)
    .eq('activo', true)
    .is('deleted_at', null)
    .maybeSingle()
  const cursoBoletin = inscripcionActiva?.curso_id ?? null

  let overrideByPeriodo = new Map<string, PeriodoCierreOverride>()
  if (cursoBoletin) {
    const { data: overrides } = await adminBoletin
      .from('periodo_cierre_cursos')
      .select('periodo_id, cerrado_at, publicado_at, abierto_at')
      .eq('curso_id', cursoBoletin)
    overrideByPeriodo = new Map(
      (overrides ?? []).map(ov => [ov.periodo_id, ov])
    )
  }

  // Curso, año, periodos and observaciones for the observaciones section
  let añoLectivoId: string | null = null
  let cursoNombre: string | undefined
  let añoNombre: string | undefined
  let cursoEscalaId: string | null = null
  if (cursoBoletin) {
    const { data: cursoRow } = await supabase
      .from('cursos')
      .select('*')
      .eq('id', cursoBoletin)
      .single()
    cursoNombre = cursoRow?.nombre
    añoLectivoId = cursoRow?.año_lectivo_id ?? null
    cursoEscalaId = cursoRow?.escala_conceptual_id ?? null
    if (añoLectivoId) {
      const { data: añoRow } = await supabase
        .from('años_lectivos')
        .select('nombre')
        .eq('id', añoLectivoId)
        .single()
      añoNombre = añoRow?.nombre
    }
  }

  const effectiveEscalaId = cursoEscalaId ?? inst.escala_conceptual_id ?? null
  const { data: escalaConceptualValoresRaw } = effectiveEscalaId
    ? await supabase
        .from('escala_valores')
        .select('codigo, label, orden, aprobado')
        .eq('escala_id', effectiveEscalaId)
        .order('orden')
    : { data: [] as EscalaConceptualValor[] }
  const escalaConceptualValores: EscalaConceptualValor[] = (escalaConceptualValoresRaw ?? []) as EscalaConceptualValor[]

  type PeriodoBoletin = { id: string; nombre: string; orden: number; publicado_at: string | null }
  const { data: periodosAnoData } = añoLectivoId
    ? await supabase
        .from('periodos')
        .select('id, nombre, orden, publicado_at')
        .eq('año_lectivo_id', añoLectivoId)
        .is('deleted_at', null)
        .order('orden')
    : { data: null }
  const periodosBoletin: PeriodoBoletin[] = [...(periodosAnoData ?? [])].sort((a, b) => a.orden - b.orden)

  const { data: observaciones } = await supabase
    .from('observaciones_boletin')
    .select('id, periodo_id, texto, updated_at')
    .eq('alumno_id', alumno_id)
  const obsMap = new Map((observaciones ?? []).map(o => [o.periodo_id, o]))

  const { data: conductasRaw } = await supabase
    .from('conducta_boletin')
    .select('periodo_id, valor')
    .eq('alumno_id', alumno_id)
  const conductaMap = new Map((conductasRaw ?? []).map(c => [c.periodo_id, c.valor]))

  // ── Notas de seguimiento (evaluaciones_referencia compartidas) ────────────
  type NotaSeguimiento = {
    evalRefId: string
    evalNombre: string
    evalTipo: string
    matId: string
    matNombre: string
    notas: Array<{ dimId: string | null; dimNombre: string | null; dimOrden: number; valor_numerico: number | null; valor_literal: string | null }>
  }
  const notasSeguimiento: NotaSeguimiento[] = []

  if (cursoBoletin) {
    const { data: materiasDelCurso } = await adminBoletin
      .from('materias')
      .select('id, materias_catalogo(nombre)')
      .eq('curso_id', cursoBoletin)
      .is('deleted_at', null)

    const materiaIds = (materiasDelCurso ?? []).map(m => m.id)

    if (materiaIds.length > 0) {
      const { data: evalRefsCompartidas } = await adminBoletin
        .from('evaluaciones_referencia')
        .select('id, nombre, tipo, materia_id, evaluacion_referencia_dimensiones(dimension_id)')
        .in('materia_id', materiaIds)
        .not('compartida_at', 'is', null)
        .is('deleted_at', null)
        .order('created_at', { ascending: true })

      const evalRefIds = (evalRefsCompartidas ?? []).map(e => e.id)

      if (evalRefIds.length > 0) {
        const { data: notasRefData } = await adminBoletin
          .from('notas_referencia')
          .select('evaluacion_ref_id, dimension_id, valor_numerico, valor_literal')
          .eq('alumno_id', alumno_id)
          .in('evaluacion_ref_id', evalRefIds)

        const { data: dimsData } = await adminBoletin
          .from('materias_dimensiones')
          .select('id, nombre, orden')
          .in('materia_id', materiaIds)

        const dimById = new Map((dimsData ?? []).map(d => [d.id, d]))

        const notaRefByEvalDim = new Map<string, { valor_numerico: number | null; valor_literal: string | null }>()
        for (const n of notasRefData ?? []) {
          notaRefByEvalDim.set(`${n.evaluacion_ref_id}::${n.dimension_id ?? '__'}`, {
            valor_numerico: n.valor_numerico,
            valor_literal: n.valor_literal,
          })
        }

        const matNombreMap = new Map(
          (materiasDelCurso ?? []).map(m => [
            m.id,
            (m.materias_catalogo as { nombre: string } | null)?.nombre ?? '',
          ])
        )

        for (const er of evalRefsCompartidas ?? []) {
          type ErRaw = typeof er & { evaluacion_referencia_dimensiones: Array<{ dimension_id: string }> }
          const erTyped = er as ErRaw
          const dimIds = erTyped.evaluacion_referencia_dimensiones.map(d => d.dimension_id)
          const cols = dimIds.length > 0 ? dimIds : [null as null]

          const notas = cols
            .map(dimId => {
              const nota = notaRefByEvalDim.get(`${er.id}::${dimId ?? '__'}`)
              if (!nota) return null
              const dim = dimId ? dimById.get(dimId) : null
              return {
                dimId,
                dimNombre: dim?.nombre ?? null,
                dimOrden: dim?.orden ?? 0,
                valor_numerico: nota.valor_numerico,
                valor_literal: nota.valor_literal,
              }
            })
            .filter((n): n is NonNullable<typeof n> => n !== null)

          if (notas.length === 0) continue

          notasSeguimiento.push({
            evalRefId: er.id,
            evalNombre: er.nombre,
            evalTipo: er.tipo,
            matId: er.materia_id,
            matNombre: matNombreMap.get(er.materia_id) ?? '',
            notas: notas.sort((a, b) => a.dimOrden - b.dimOrden),
          })
        }
      }
    }
  }

  // Group notas de seguimiento by materia
  type SeguimientoMateria = { matNombre: string; evalRefs: NotaSeguimiento[] }
  const seguimientoByMat = new Map<string, SeguimientoMateria>()
  for (const ns of notasSeguimiento) {
    if (!seguimientoByMat.has(ns.matId)) {
      seguimientoByMat.set(ns.matId, { matNombre: ns.matNombre, evalRefs: [] })
    }
    seguimientoByMat.get(ns.matId)!.evalRefs.push(ns)
  }

  // Boletín shows only published periods for all roles
  const notasVisible = (notas ?? []).filter(n => {
    const ev = n.evaluaciones as Evaluacion | null
    if (!ev?.periodo_id || !ev?.periodos) return false
    const ov = overrideByPeriodo.get(ev.periodo_id) ?? null
    return isPublicadoParaCurso(
      (ev.periodos as { publicado_at: string | null }).publicado_at,
      ov
    )
  })

  const templateColMap = new Map<string, TemplateCol>()
  const materiaDataMap = new Map<string, MateriaData>()

  for (const nota of notasVisible) {
    const ev = nota.evaluaciones as Evaluacion | null
    if (!ev?.materias) continue
    const matId = ev.materias.id
    const matNombre = (ev.materias.materias_catalogo as { nombre: string } | null)?.nombre ?? ''

    if (!materiaDataMap.has(matId)) {
      materiaDataMap.set(matId, {
        nombre: matNombre,
        notasMap: new Map(),
        definitivaMap: new Map(),
        dimensions: new Map(),
      })
    }
    const matData = materiaDataMap.get(matId)!

    if (nota.materias_dimensiones) {
      const dim = nota.materias_dimensiones as Dimension
      matData.dimensions.set(dim.id, dim)
    }

    const notaWithEv: NotaWithEv = { ...nota, _ev: ev }
    const dimId = nota.dimension_id ?? null

    if (ev.tipo === 'definitiva_anual') {
      matData.definitivaMap.set(dimId, notaWithEv)
    } else if (ev.template_id) {
      if (!templateColMap.has(ev.template_id)) {
        const tpl = ev.evaluaciones_template as EvalTemplate | null
        templateColMap.set(ev.template_id, {
          templateId: ev.template_id,
          nombre: tpl?.nombre ?? ev.nombre,
          orden: tpl?.orden ?? 0,
          tipo: ev.tipo,
          periodoId: ev.periodo_id,
          periodoNombre: ev.periodos?.nombre ?? 'Sin período',
          periodoOrden: ev.periodos?.orden ?? 9999,
        })
      }
      if (!matData.notasMap.has(ev.template_id)) matData.notasMap.set(ev.template_id, new Map())
      matData.notasMap.get(ev.template_id)!.set(dimId, notaWithEv)
    }
  }

  // Sort columns: período.orden → template.orden
  const allSortedCols = [...templateColMap.values()].sort((a, b) =>
    a.periodoOrden !== b.periodoOrden ? a.periodoOrden - b.periodoOrden : a.orden - b.orden
  )
  const sortedCols = allSortedCols.filter(c => c.tipo !== 'concepto')
  const sortedColsConceptuales = allSortedCols.filter(c => c.tipo === 'concepto')

  // Group columns by período for row-1 headers
  type PeriodoGroup = { id: string | null; nombre: string; orden: number; cols: TemplateCol[] }
  const periodoGroups: PeriodoGroup[] = []
  for (const col of sortedCols) {
    const existing = periodoGroups.find(g => g.id === col.periodoId)
    if (existing) {
      existing.cols.push(col)
    } else {
      periodoGroups.push({ id: col.periodoId, nombre: col.periodoNombre, orden: col.periodoOrden, cols: [col] })
    }
  }
  const periodoGroupsConceptuales: PeriodoGroup[] = []
  for (const col of sortedColsConceptuales) {
    const existing = periodoGroupsConceptuales.find(g => g.id === col.periodoId)
    if (existing) {
      existing.cols.push(col)
    } else {
      periodoGroupsConceptuales.push({ id: col.periodoId, nombre: col.periodoNombre, orden: col.periodoOrden, cols: [col] })
    }
  }

  const hasDefinitiva = [...materiaDataMap.values()].some(m => m.definitivaMap.size > 0)
  const hasDimensionCol = [...materiaDataMap.values()].some(m => m.dimensions.size > 0)
  const noData = materiaDataMap.size === 0 && sortedCols.length === 0 && sortedColsConceptuales.length === 0

  // Fetch docentes for visible materias (admin client: personas RLS is own-only)
  type DocenteMateria = { nombre: string; apellido: string | null; materias: string[] }
  const docentesMateriaMap: DocenteMateria[] = []
  if (materiaDataMap.size > 0) {
    const adminClient = createAdminClient()
    const { data: mdRows } = await adminClient
      .from('materia_docentes')
      .select('materia_id, personas(nombre, apellido)')
      .in('materia_id', [...materiaDataMap.keys()])
    type MDRow = { materia_id: string; personas: { nombre: string; apellido: string | null } | null }
    const byPersona = new Map<string, { nombre: string; apellido: string | null; materias: string[] }>()
    for (const row of (mdRows ?? []) as MDRow[]) {
      if (!row.personas) continue
      const key = `${row.personas.nombre}__${row.personas.apellido ?? ''}`
      const matNombre = materiaDataMap.get(row.materia_id)?.nombre ?? ''
      if (byPersona.has(key)) {
        byPersona.get(key)!.materias.push(matNombre)
      } else {
        byPersona.set(key, { nombre: row.personas.nombre, apellido: row.personas.apellido, materias: matNombre ? [matNombre] : [] })
      }
    }
    docentesMateriaMap.push(...byPersona.values())
  }

  function formatNota(nota: NotaWithEv | undefined): string {
    if (!nota) return '—'
    if (nota.valor_literal === 'A') return 'Ausente'
    if (nota.valor_numerico !== null) return nota.valor_numerico.toString()
    const dim = nota.materias_dimensiones as Dimension | null
    if (nota.valor_literal && (dim?.tipo === 'conceptual' || nota._ev.tipo === 'concepto')) {
      return labelFromScale(nota.valor_literal, escalaConceptualValores)
    }
    return nota.valor_literal ?? '—'
  }

  return (
    <div>
      {/* Toolbar — hidden on print */}
      <div className="flex items-center justify-between mb-6 print:hidden">
        <Button variant="ghost" size="sm" render={<Link href={backHref} />}>
          <ArrowLeft data-icon="inline-start" />
          Volver
        </Button>
        <PrintButton alumnoNombre={alumno.apellido ? `${alumno.apellido}, ${alumno.nombre}` : alumno.nombre} />
      </div>

      <div className="max-w-5xl mx-auto print:max-w-none">
        {/* Header */}
        <div className="text-center mb-6 pb-4 border-b">
          {inst.logo_rectangular_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={inst.logo_rectangular_url} alt={inst.nombre} className="mx-auto mb-3 h-12 object-contain print:h-10" />
          )}
          <p className="text-sm text-muted-foreground print:text-gray-600">{inst.nombre}</p>
          <h1 className="text-xl font-bold mt-1 md:text-2xl">Libreta de Calificaciones</h1>
          <div className="flex justify-center gap-6 mt-3 text-sm">
            <span><strong>Alumno:</strong> {alumno.apellido ? `${alumno.apellido}, ${alumno.nombre}` : alumno.nombre}</span>
            {cursoNombre && <span><strong>Curso:</strong> {cursoNombre}</span>}
            {añoNombre && <span><strong>Año:</strong> {añoNombre}</span>}
          </div>
        </div>

        {/* Notas — tabla numérica */}
        {noData ? (
          <p className="text-center text-muted-foreground py-8">
            {isResponsableOnly ? 'Aún no hay períodos publicados.' : 'Sin notas registradas.'}
          </p>
        ) : sortedCols.length === 0 ? null : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                {/* Fila 1: períodos */}
                <tr className="text-xs uppercase tracking-wide text-muted-foreground print:text-gray-600">
                  <th className="text-left pb-1 pr-4 font-medium border-b-2 border-border" rowSpan={2}>
                    Materia
                  </th>
                  {hasDimensionCol && (
                    <th className="pb-1 pr-4 border-b-2 border-border" rowSpan={2} />
                  )}
                  {periodoGroups.map(pg => (
                    <th
                      key={pg.id ?? 'sin-periodo'}
                      colSpan={pg.cols.length}
                      className="text-center pb-1 px-1 font-semibold border-b border-border/50 capitalize"
                    >
                      {pg.nombre}
                    </th>
                  ))}
                  {hasDefinitiva && (
                    <th
                      className="text-center pb-1 px-2 font-semibold border-b-2 border-border"
                      rowSpan={2}
                    >
                      Definitiva
                    </th>
                  )}
                </tr>
                {/* Fila 2: nombres de template */}
                <tr className="text-xs text-muted-foreground print:text-gray-600">
                  {sortedCols.map(col => (
                    <th
                      key={col.templateId}
                      className="text-center pb-1 px-2 font-medium border-b-2 border-border capitalize whitespace-nowrap"
                    >
                      {col.nombre}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...materiaDataMap.entries()].map(([matId, matData]) => {
                  const sortedDims = [...matData.dimensions.values()].sort((a, b) => a.orden - b.orden)
                  const hasDims = sortedDims.length > 0
                  if (hasDims) {
                    return sortedDims.map((dim, dimIdx) => (
                      <tr
                        key={dim.id}
                        className={`print:border-gray-200 ${
                          dimIdx === 0
                            ? 'border-t-2 border-border/60'
                            : 'border-t border-muted/40'
                        }`}
                      >
                        {/* Materia name cell — spans all dim rows */}
                        {dimIdx === 0 && (
                          <td
                            className="py-1.5 pr-4 font-medium align-top"
                            rowSpan={sortedDims.length}
                          >
                            {matData.nombre}
                          </td>
                        )}
                        {/* Dimension name */}
                        {hasDimensionCol && (
                          <td className="py-1.5 pr-4 text-sm text-muted-foreground print:text-gray-600 whitespace-nowrap">
                            {dim.nombre}
                          </td>
                        )}
                        {/* Template columns for this dimension */}
                        {sortedCols.map(col => {
                          const nota = matData.notasMap.get(col.templateId)?.get(dim.id)
                          const isAusente = nota?.valor_literal === 'A'
                          return (
                            <td key={col.templateId} className="text-center py-1.5 px-2">
                              <span className={isAusente ? 'text-orange-600 font-medium' : 'font-semibold'}>
                                {formatNota(nota)}
                              </span>
                              {nota?.observacion && (
                                <span className="block text-xs italic font-normal text-muted-foreground print:text-gray-500">
                                  {nota.observacion}
                                </span>
                              )}
                            </td>
                          )
                        })}
                        {/* Definitiva — only on first dim row */}
                        {hasDefinitiva && (
                          <td className={`text-center py-1.5 px-2 ${dimIdx === 0 ? 'font-semibold' : 'text-muted-foreground/40'}`}>
                            {dimIdx === 0
                              ? formatNota(matData.definitivaMap.get(null) ?? matData.definitivaMap.get(dim.id))
                              : ''}
                          </td>
                        )}
                      </tr>
                    ))
                  }

                  // Single row — no dimensions
                  return (
                    <tr key={matId} className="border-t-2 border-border/60 print:border-gray-300">
                      <td className="py-1.5 pr-4 font-medium">
                        {matData.nombre}
                      </td>
                      {hasDimensionCol && <td />}
                      {sortedCols.map(col => {
                        const nota = matData.notasMap.get(col.templateId)?.get(null)
                        const isAusente = nota?.valor_literal === 'A'
                        return (
                          <td key={col.templateId} className="text-center py-1.5 px-2">
                            <span className={isAusente ? 'text-orange-600 font-medium' : 'font-semibold'}>
                              {formatNota(nota)}
                            </span>
                            {nota?.observacion && (
                              <span className="block text-xs italic font-normal text-muted-foreground print:text-gray-500">
                                {nota.observacion}
                              </span>
                            )}
                          </td>
                        )
                      })}
                      {hasDefinitiva && (
                        <td className="text-center py-1.5 px-2 font-semibold">
                          {formatNota(matData.definitivaMap.get(null))}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Evaluación Conceptual */}
        {sortedColsConceptuales.length > 0 && (
          <div className="mt-6">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 print:text-gray-600">
              Evaluación Conceptual
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="text-xs uppercase tracking-wide text-muted-foreground print:text-gray-600">
                    <th className="text-left pb-1 pr-4 font-medium border-b-2 border-border" rowSpan={2}>
                      Materia
                    </th>
                    {periodoGroupsConceptuales.map(pg => (
                      <th
                        key={pg.id ?? 'sin-periodo'}
                        colSpan={pg.cols.length}
                        className="text-center pb-1 px-1 font-semibold border-b border-border/50 capitalize"
                      >
                        {pg.nombre}
                      </th>
                    ))}
                  </tr>
                  <tr className="text-xs text-muted-foreground print:text-gray-600">
                    {sortedColsConceptuales.map(col => (
                      <th
                        key={col.templateId}
                        className="text-center pb-1 px-2 font-medium border-b-2 border-border capitalize whitespace-nowrap"
                      >
                        {col.nombre}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...materiaDataMap.entries()]
                    .filter(([, matData]) => sortedColsConceptuales.some(col => matData.notasMap.has(col.templateId)))
                    .map(([matId, matData]) => (
                      <tr key={matId} className="border-t-2 border-border/60 print:border-gray-300">
                        <td className="py-1.5 pr-4 font-medium">{matData.nombre}</td>
                        {sortedColsConceptuales.map(col => {
                          const nota = matData.notasMap.get(col.templateId)?.get(null)
                          const isAusente = nota?.valor_literal === 'A'
                          return (
                            <td key={col.templateId} className="text-center py-1.5 px-2">
                              <span className={isAusente ? 'text-orange-600 font-medium' : 'font-semibold'}>
                                {formatNota(nota)}
                              </span>
                              {nota?.observacion && (
                                <span className="block text-xs italic font-normal text-muted-foreground print:text-gray-500">
                                  {nota.observacion}
                                </span>
                              )}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Asistencia */}
        {asistenciaMap.size > 0 && (
          <div className="mt-4">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 print:text-gray-600">
              Asistencia
            </h2>
            <div className="flex flex-col gap-1">
              {[...materiaDataMap.entries()]
                .filter(([matId]) => {
                  const a = asistenciaMap.get(matId)
                  return a && (a.inasistencias_justificadas + a.inasistencias_injustificadas) > 0
                })
                .map(([matId, matData]) => {
                  const a = asistenciaMap.get(matId)!
                  const total = a.inasistencias_justificadas + a.inasistencias_injustificadas
                  const partes: string[] = []
                  if (a.inasistencias_injustificadas > 0)
                    partes.push(`${a.inasistencias_injustificadas} injustificada${a.inasistencias_injustificadas !== 1 ? 's' : ''}`)
                  if (a.inasistencias_justificadas > 0)
                    partes.push(`${a.inasistencias_justificadas} justificada${a.inasistencias_justificadas !== 1 ? 's' : ''}`)
                  return (
                    <p key={matId} className="text-sm text-muted-foreground print:text-gray-600">
                      <span className="font-medium text-foreground print:text-black">{matData.nombre}</span>
                      {' — '}
                      {total} inasistencia{total !== 1 ? 's' : ''}
                      {partes.length > 0 && ` (${partes.join(', ')})`}
                    </p>
                  )
                })}
            </div>
          </div>
        )}

        {/* Conducta */}
        {conductaMap.size > 0 && (
          <div className="mt-4">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 print:text-gray-600">
              Conducta
            </h2>
            <div className="flex flex-col gap-1">
              {periodosBoletin
                .filter(p => conductaMap.has(p.id))
                .map(p => (
                  <p key={p.id} className="text-sm text-muted-foreground print:text-gray-600">
                    <span className="font-medium text-foreground print:text-black">{p.nombre}</span>
                    {' — '}
                    {conductaMap.get(p.id)}
                  </p>
                ))}
            </div>
          </div>
        )}

        {/* Observaciones del docente — solo períodos con texto */}
        {obsMap.size > 0 && (
          <div className="mt-8">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-3 print:text-gray-600">
              Observaciones del docente
            </h2>
            <div className="flex flex-col gap-4">
              {periodosBoletin
                .filter(p => obsMap.has(p.id))
                .map(p => {
                  const obs = obsMap.get(p.id)
                  return (
                    <div key={p.id}>
                      <p className="text-xs font-medium text-muted-foreground mb-1 print:text-gray-600">{p.nombre}</p>
                      <ObservacionEditor
                        alumnoId={alumno_id}
                        periodoId={p.id}
                        periodoNombre={p.nombre}
                        initialTexto={obs?.texto ?? ''}
                        canEdit={false}
                      />
                    </div>
                  )
                })
              }
            </div>
          </div>
        )}


        {/* Notas de seguimiento */}
        {seguimientoByMat.size > 0 && (
          <div className="mt-8">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-3 print:text-gray-600">
              Notas de seguimiento
            </h2>
            <div className="rounded-md border overflow-hidden print:border-gray-300">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-muted/30 border-b print:bg-gray-50">
                    <th className="text-left px-4 py-2 font-medium text-xs text-muted-foreground print:text-gray-600">Evaluación</th>
                    <th className="text-left px-4 py-2 font-medium text-xs text-muted-foreground print:text-gray-600">Dimensión</th>
                    <th className="text-center px-4 py-2 font-medium text-xs text-muted-foreground print:text-gray-600">Nota</th>
                  </tr>
                </thead>
                <tbody>
                  {[...seguimientoByMat.entries()].map(([matId, { matNombre, evalRefs }]) => (
                    <>
                      <tr key={`seg-mat-${matId}`} className="border-t border-b bg-muted/10 print:bg-gray-50/50">
                        <td colSpan={3} className="px-4 py-1.5 text-xs font-semibold text-muted-foreground print:text-gray-500">
                          {matNombre}
                        </td>
                      </tr>
                      {evalRefs.map(er => {
                        const hasDims = er.notas.some(n => n.dimNombre)
                        if (!hasDims) {
                          return (
                            <tr key={er.evalRefId} className="border-t border-border/40">
                              <td className="px-4 py-2 font-medium">{er.evalNombre}</td>
                              <td className="px-4 py-2 text-muted-foreground print:text-gray-500">—</td>
                              <td className="px-4 py-2 text-center font-semibold">
                                {er.notas[0]?.valor_numerico?.toString() ?? er.notas[0]?.valor_literal ?? '—'}
                              </td>
                            </tr>
                          )
                        }
                        return er.notas.map((n, nIdx) => (
                          <tr key={`${er.evalRefId}::${n.dimId ?? '__'}`} className="border-t border-border/40">
                            {nIdx === 0 && (
                              <td className="px-4 py-2 font-medium align-top" rowSpan={er.notas.length}>
                                {er.evalNombre}
                              </td>
                            )}
                            <td className="px-4 py-2 text-muted-foreground print:text-gray-500">{n.dimNombre ?? '—'}</td>
                            <td className="px-4 py-2 text-center font-semibold">
                              {n.valor_numerico?.toString() ?? n.valor_literal ?? '—'}
                            </td>
                          </tr>
                        ))
                      })}
                    </>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Firmas — print only */}
        <FirmasSection
          directorNombre={inst.director_nombre ?? null}
          directorCargo={inst.director_cargo ?? null}
          instNombre={inst.nombre}
          docentes={docentesMateriaMap}
        />

        {/* Footer */}
        <div className="mt-8 pt-4 border-t text-xs text-muted-foreground print:text-gray-500 text-center print:hidden">
          Libreta Digital · {inst.nombre}
        </div>
      </div>
    </div>
  )
}
