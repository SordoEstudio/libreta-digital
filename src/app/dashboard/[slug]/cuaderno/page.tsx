import { requireSession, isSuperadmin, hasAnyRole, hasRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { redirect, notFound } from 'next/navigation'
import { NotebookPen } from 'lucide-react'
import CuadernoSelectores from './cuaderno-selectores'
import CuadernoTabla from './cuaderno-tabla'
import CuadernoNuevaInstanciaBtn from './cuaderno-nueva-instancia-btn'
import CuadernoUnidadesSheet from './cuaderno-unidades-sheet'
import { MobileOrientationGuard } from '@/components/mobile-orientation-guard'
import { isCerradoParaCurso, PeriodoCierreOverride } from '@/lib/cierre-periodo'

type Params = { params: Promise<{ slug: string }>; searchParams: Promise<{ materia_id?: string; periodo_id?: string }> }

export default async function CuadernoPage({ params, searchParams }: Params) {
  const { slug } = await params
  const { materia_id, periodo_id } = await searchParams
  const session = await requireSession()

  const supabase = await createClient()
  const { data: inst } = await supabase
    .from('instituciones')
    .select('id, nota_aprobacion')
    .eq('slug', slug)
    .is('deleted_at', null)
    .single()

  if (!inst) {
    if (isSuperadmin(session)) redirect('/dashboard/instituciones')
    notFound()
  }
  if (!isSuperadmin(session) && !hasAnyRole(session, inst.id, ['admin', 'docente']))
    redirect(`/dashboard/${slug}`)

  const isAdminLevel = isSuperadmin(session) || hasRole(session, inst.id, 'admin')

  const notaAprobacion: number | null = (inst as { nota_aprobacion?: number | null }).nota_aprobacion ?? null

  // Fetch materias accessible by this user
  let materiasQuery = supabase
    .from('materias')
    .select('id, materias_catalogo(nombre), cursos(id, nombre, deleted_at)')
    .eq('institucion_id', inst.id)
    .is('deleted_at', null)
    .order('id')

  if (!isAdminLevel && session.persona_id) {
    // Docente: only their assigned materias
    const { data: assignments } = await supabase
      .from('materia_docentes')
      .select('materia_id')
      .eq('persona_id', session.persona_id)
    const ids = (assignments ?? []).map(a => a.materia_id)
    if (ids.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
          <NotebookPen className="size-12 text-muted-foreground/40" />
          <p className="text-muted-foreground">No tenés materias asignadas.</p>
        </div>
      )
    }
    materiasQuery = materiasQuery.in('id', ids)
  }

  const { data: materiasRaw } = await materiasQuery

  type MateriaRaw = {
    id: string
    materias_catalogo: { nombre: string } | null
    cursos: { id: string; nombre: string; deleted_at: string | null } | null
  }

  const materias = (materiasRaw ?? [])
    .filter((m: MateriaRaw) => !m.cursos?.deleted_at)
    .map((m: MateriaRaw) => ({
      id: m.id,
      nombre: (m.materias_catalogo as { nombre: string } | null)?.nombre ?? '(sin nombre)',
      cursoNombre: m.cursos?.nombre ?? '',
      cursoId: m.cursos?.id ?? '',
      añoLectivoId: null as string | null,
    }))
    .sort((a, b) => {
      const cursoComp = a.cursoNombre.localeCompare(b.cursoNombre, 'es')
      if (cursoComp !== 0) return cursoComp
      return a.nombre.localeCompare(b.nombre, 'es')
    })

  // Resolve selected materia — default to first materia (sorted by curso then nombre)
  const selectedMateria = materia_id
    ? materias.find(m => m.id === materia_id)
    : (materias[0] ?? null)

  // Fetch año_lectivo_id for the selected materia's curso (separate query to avoid ñ parser issue)
  type Periodo = { id: string; nombre: string; orden: number; activo: boolean | null; cerrado_at: string | null; tipo: string | null }
  let periodos: Periodo[] = []
  if (selectedMateria?.cursoId) {
    const { data: cursoData } = await supabase
      .from('cursos')
      .select('*')
      .eq('id', selectedMateria.cursoId)
      .single()
    if (cursoData?.año_lectivo_id) {
      const { data: periodoRows } = await supabase
        .from('periodos')
        .select('id, nombre, orden, activo, cerrado_at, tipo')
        .eq('año_lectivo_id', cursoData.año_lectivo_id)
        .order('orden')
      periodos = (periodoRows ?? []) as Periodo[]
    }
  }

  // Auto-redirect to active period when landing with no params
  if (!materia_id && !periodo_id && selectedMateria && periodos.length > 0) {
    const activePeriodo =
      periodos.find(p => p.activo) ??
      periodos.find(p => !p.cerrado_at) ??
      periodos[periodos.length - 1]
    if (activePeriodo) {
      redirect(`/dashboard/${slug}/cuaderno?materia_id=${selectedMateria.id}&periodo_id=${activePeriodo.id}`)
    }
  }

  const isTodos = !periodo_id  // no param = "Todos"

  const selectedPeriodo = isTodos
    ? null
    : periodos.find(p => p.id === periodo_id) ?? null

  let cierreOverride: PeriodoCierreOverride = null
  if (selectedPeriodo && selectedMateria?.cursoId) {
    const { data: ov } = await supabase
      .from('periodo_cierre_cursos')
      .select('cerrado_at, publicado_at, abierto_at')
      .eq('periodo_id', selectedPeriodo.id)
      .eq('curso_id', selectedMateria.cursoId)
      .maybeSingle()
    cierreOverride = ov ?? null
  }
  const periodoCerrado = selectedPeriodo
    ? isCerradoParaCurso(selectedPeriodo.cerrado_at, cierreOverride)
    : false

  let closedPeriodoIds = new Set<string>()
  if (isTodos && selectedMateria?.cursoId && periodos.length > 0) {
    const { data: allOverrides } = await supabase
      .from('periodo_cierre_cursos')
      .select('periodo_id, cerrado_at, publicado_at, abierto_at')
      .eq('curso_id', selectedMateria.cursoId)
      .in('periodo_id', periodos.map(p => p.id))
    const overrideMap = new Map((allOverrides ?? []).map(o => [o.periodo_id, o]))
    for (const p of periodos) {
      if (isCerradoParaCurso(p.cerrado_at, overrideMap.get(p.id) ?? null)) {
        closedPeriodoIds.add(p.id)
      }
    }
  } else if (selectedPeriodo && periodoCerrado) {
    closedPeriodoIds.add(selectedPeriodo.id)
  }

  // Fetch unidades for the selected materia
  type Unidad = { id: string; nombre: string; orden: number; fecha_inicio: string | null; fecha_fin: string | null }
  const { data: unidadesRaw } = selectedMateria
    ? await supabase
        .from('unidades')
        .select('id, nombre, orden, fecha_inicio, fecha_fin')
        .eq('materia_id', selectedMateria.id)
        .is('deleted_at', null)
        .order('orden')
    : { data: [] }
  const unidades = (unidadesRaw ?? []) as Unidad[]

  type EvalLibretaCol = {
    id: string
    nombre: string
    tipo: string
    periodo_id: string | null
    dimensionIds: string[]
    dimensiones: Array<{ id: string; nombre: string; orden: number }>
    notasMap: Record<string, string>
    recuperatorio: {
      id: string
      nombre: string
      dimensionIds: string[]
      dimensiones: Array<{ id: string; nombre: string; orden: number }>
      notasMap: Record<string, string>
    } | null
  }

  // Only fetch table data when both materia + periodo selected (or anual)
  let tableData: {
    alumnos: Array<{ id: string; nombre: string; apellido: string | null }>
    evalRefs: Array<{
      id: string
      nombre: string
      tipo: 'numerica' | 'conceptual'
      periodoId: string | null
      compartidaAt: string | null
      dimensionIds: string[]
      unidadIds: string[]
      dimensiones: Array<{ id: string; nombre: string; orden: number }>
      notasMap: Record<string, string>
    }>
    allMaterialDims: Array<{ id: string; nombre: string; orden: number }>
    closedPeriodoIds: Set<string>
    evalsLibreta: EvalLibretaCol[]
    notaAprobacion: number | null
    observacionesMap?: Record<string, string>
    asistenciaMap?: Record<string, number>
    conductaMap?: Record<string, string>
  } | null = null

  if (selectedMateria && (selectedPeriodo || isTodos)) {
    // Alumnos inscriptos en el curso
    const { data: inscripciones } = await supabase
      .from('alumno_inscripciones')
      .select('alumno_id')
      .eq('curso_id', selectedMateria.cursoId)
      .eq('activo', true)
      .is('deleted_at', null)

    const alumnoIds = (inscripciones ?? []).map(i => i.alumno_id)

    const { data: alumnosRaw } = alumnoIds.length > 0
      ? await supabase
          .from('alumnos')
          .select('id, nombre, apellido')
          .in('id', alumnoIds)
          .eq('activo', true)
          .is('deleted_at', null)
      : { data: [] }

    const alumnos = alumnosRaw ?? []

    // Dimensiones de la materia
    const { data: dimRows } = await supabase
      .from('materias_dimensiones')
      .select('id, nombre, orden')
      .eq('materia_id', selectedMateria.id)
      .order('orden')

    const allMaterialDims = (dimRows ?? []) as Array<{ id: string; nombre: string; orden: number }>
    const dimMap = new Map(allMaterialDims.map(d => [d.id, d]))

    // Eval refs for this materia + period
    const evalRefsQueryBase = supabase
      .from('evaluaciones_referencia')
      .select('id, nombre, tipo, periodo_id, compartida_at, evaluacion_referencia_dimensiones(dimension_id), evaluacion_referencia_unidades(unidad_id)')
      .eq('materia_id', selectedMateria.id)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
    const { data: evalRefsRaw } = isTodos
      ? await evalRefsQueryBase
      : await evalRefsQueryBase.eq('periodo_id', selectedPeriodo!.id)

    type EvalRefRaw = {
      id: string
      nombre: string
      tipo: string
      periodo_id: string | null
      compartida_at: string | null
      evaluacion_referencia_dimensiones: Array<{ dimension_id: string }>
      evaluacion_referencia_unidades: Array<{ unidad_id: string }>
    }

    const evalRefIds = (evalRefsRaw ?? []).map((ev: EvalRefRaw) => ev.id)

    // Notas referencia for all these eval refs
    let notasRefRaw: Array<{ evaluacion_ref_id: string; alumno_id: string; dimension_id: string | null; valor_numerico: number | null; valor_literal: string | null }> = []
    if (evalRefIds.length > 0) {
      const { data: nr } = await supabase
        .from('notas_referencia')
        .select('evaluacion_ref_id, alumno_id, dimension_id, valor_numerico, valor_literal')
        .in('evaluacion_ref_id', evalRefIds)
        .is('deleted_at', null)
      notasRefRaw = (nr ?? [])
    }

    // Build notasMap per eval ref
    const notasByRef = new Map<string, Record<string, string>>()
    for (const n of notasRefRaw) {
      if (!notasByRef.has(n.evaluacion_ref_id)) notasByRef.set(n.evaluacion_ref_id, {})
      const key = `${n.alumno_id}::${n.dimension_id ?? '__'}`
      notasByRef.get(n.evaluacion_ref_id)![key] = n.valor_numerico?.toString() ?? n.valor_literal ?? ''
    }

    const evalRefs = (evalRefsRaw ?? []).map((ev: EvalRefRaw) => {
      const resolvedDims = ev.evaluacion_referencia_dimensiones
        .map(d => dimMap.get(d.dimension_id))
        .filter((d): d is { id: string; nombre: string; orden: number } => d !== null && d !== undefined)
        .sort((a, b) => a.orden - b.orden)

      return {
        id: ev.id,
        nombre: ev.nombre,
        tipo: ev.tipo as 'numerica' | 'conceptual',
        periodoId: ev.periodo_id ?? null,
        compartidaAt: ev.compartida_at ?? null,
        dimensionIds: ev.evaluacion_referencia_dimensiones.map(d => d.dimension_id),
        unidadIds: ev.evaluacion_referencia_unidades.map(u => u.unidad_id),
        dimensiones: resolvedDims,
        notasMap: notasByRef.get(ev.id) ?? {},
      }
    })

    // Fetch all evaluaciones for this materia+período (including recuperatorios)
    const evalsQueryBase = supabase
      .from('evaluaciones')
      .select('id, nombre, tipo, permite_recuperatorio, recuperatorio_de_evaluacion_id, orden, periodo_id, evaluacion_dimensiones(dimension_id)')
      .eq('materia_id', selectedMateria.id)
      .is('deleted_at', null)
      .order('orden')
    const { data: evalsRaw } = isTodos
      ? await evalsQueryBase
      : await evalsQueryBase.eq('periodo_id', selectedPeriodo!.id)

    type EvalRaw = NonNullable<typeof evalsRaw>[number]
    const allEvalsFiltered = evalsRaw ?? []
    const periodoOrdenMap = new Map(periodos.map(p => [p.id, p.orden]))
    const primaryEvals = allEvalsFiltered
      .filter((ev: EvalRaw) => !ev.recuperatorio_de_evaluacion_id)
      .sort((a: EvalRaw, b: EvalRaw) => {
        const pA = periodoOrdenMap.get(a.periodo_id ?? '') ?? 0
        const pB = periodoOrdenMap.get(b.periodo_id ?? '') ?? 0
        if (pA !== pB) return pA - pB
        return (a.orden ?? 0) - (b.orden ?? 0)
      })
    const recuperatorioEvals = allEvalsFiltered.filter((ev: EvalRaw) => !!ev.recuperatorio_de_evaluacion_id)
    const recuperatorioByParent = new Map(
      recuperatorioEvals.map((ev: EvalRaw) => [ev.recuperatorio_de_evaluacion_id!, ev])
    )

    // Fetch notas for all eval IDs
    const libretaEvalIds = allEvalsFiltered.map((ev: EvalRaw) => ev.id)
    let notasLibretaRaw: Array<{ evaluacion_id: string; alumno_id: string; dimension_id: string | null; valor_numerico: number | null; valor_literal: string | null }> = []
    if (libretaEvalIds.length > 0) {
      const { data: nl } = await supabase
        .from('notas')
        .select('evaluacion_id, alumno_id, dimension_id, valor_numerico, valor_literal')
        .in('evaluacion_id', libretaEvalIds)
        .in('alumno_id', alumnoIds)
        .is('deleted_at', null)
      notasLibretaRaw = nl ?? []
    }

    // Build notasMap per eval
    const notasByEval = new Map<string, Record<string, string>>()
    for (const n of notasLibretaRaw) {
      if (!notasByEval.has(n.evaluacion_id)) notasByEval.set(n.evaluacion_id, {})
      const key = `${n.alumno_id}::${n.dimension_id ?? '__'}`
      notasByEval.get(n.evaluacion_id)![key] =
        n.valor_numerico?.toString() ?? n.valor_literal ?? ''
    }

    // Build evalsLibreta
    const evalsLibreta: EvalLibretaCol[] = primaryEvals.map((ev: EvalRaw) => {
      const dims = (ev.evaluacion_dimensiones as Array<{ dimension_id: string }>)
        .map(d => dimMap.get(d.dimension_id))
        .filter((d): d is { id: string; nombre: string; orden: number } => d != null)
        .sort((a, b) => a.orden - b.orden)

      const recup = recuperatorioByParent.get(ev.id) ?? null
      const recupDims = recup
        ? (recup.evaluacion_dimensiones as Array<{ dimension_id: string }>)
            .map(d => dimMap.get(d.dimension_id))
            .filter((d): d is { id: string; nombre: string; orden: number } => d != null)
            .sort((a, b) => a.orden - b.orden)
        : []

      return {
        id: ev.id,
        nombre: ev.nombre,
        tipo: ev.tipo,
        periodo_id: ev.periodo_id ?? null,
        dimensionIds: (ev.evaluacion_dimensiones as Array<{ dimension_id: string }>).map(d => d.dimension_id),
        dimensiones: dims,
        notasMap: notasByEval.get(ev.id) ?? {},
        recuperatorio: recup ? {
          id: recup.id,
          nombre: recup.nombre,
          dimensionIds: (recup.evaluacion_dimensiones as Array<{ dimension_id: string }>).map(d => d.dimension_id),
          dimensiones: recupDims,
          notasMap: notasByEval.get(recup.id) ?? {},
        } : null,
      }
    })

    // Observaciones, asistencia, conducta — solo cuando hay período específico seleccionado
    let observacionesMap: Record<string, string> | undefined
    let asistenciaMap: Record<string, number> | undefined
    let conductaMap: Record<string, string> | undefined
    if (selectedPeriodo && alumnoIds.length > 0) {
      const [obsResult, asistResult, conductaResult] = await Promise.all([
        supabase
          .from('observaciones_boletin')
          .select('alumno_id, texto')
          .in('alumno_id', alumnoIds)
          .eq('periodo_id', selectedPeriodo.id),
        supabase
          .from('asistencia_resumen')
          .select('alumno_id, inasistencias_justificadas, inasistencias_injustificadas')
          .eq('materia_id', selectedMateria.id)
          .eq('periodo_id', selectedPeriodo.id),
        supabase
          .from('conducta_boletin')
          .select('alumno_id, valor')
          .in('alumno_id', alumnoIds)
          .eq('periodo_id', selectedPeriodo.id),
      ])
      observacionesMap = {}
      for (const o of obsResult.data ?? []) {
        if (o.alumno_id) observacionesMap[o.alumno_id] = o.texto
      }
      asistenciaMap = {}
      for (const a of asistResult.data ?? []) {
        const total = a.inasistencias_justificadas + a.inasistencias_injustificadas
        if (total > 0) asistenciaMap[a.alumno_id] = total
      }
      conductaMap = {}
      for (const c of conductaResult.data ?? []) {
        if (c.alumno_id) conductaMap[c.alumno_id] = c.valor
      }
    }

    tableData = {
      alumnos,
      evalRefs,
      allMaterialDims,
      closedPeriodoIds,
      evalsLibreta,
      notaAprobacion,
      observacionesMap,
      asistenciaMap,
      conductaMap,
    }
  }

  return (
    <div className="flex flex-col gap-4 min-w-0">
      {/* Toolbar: selectors + actions */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <CuadernoSelectores
          slug={slug}
          materias={materias.map(m => ({ id: m.id, nombre: m.nombre, cursoNombre: m.cursoNombre }))}
          periodos={periodos.map(p => ({ id: p.id, nombre: p.nombre }))}
          selectedMateriaId={selectedMateria?.id ?? null}
          selectedPeriodoId={selectedPeriodo?.id ?? null}
        />
        {tableData && (selectedPeriodo || isTodos) && (
          <div className="flex gap-2 shrink-0">
            <CuadernoUnidadesSheet
              materiaId={selectedMateria!.id}
              unidades={unidades.map(u => ({
                id: u.id,
                nombre: u.nombre,
                orden: u.orden,
                fechaInicio: u.fecha_inicio,
                fechaFin: u.fecha_fin,
              }))}
            />
            <CuadernoNuevaInstanciaBtn
              materiaId={selectedMateria!.id}
              periodos={periodos}
              dimensiones={tableData.allMaterialDims}
              unidades={unidades.map(u => ({
                id: u.id,
                nombre: u.nombre,
                orden: u.orden,
                fecha_inicio: u.fecha_inicio,
                fecha_fin: u.fecha_fin,
              }))}
            />
          </div>
        )}
      </div>

      {!selectedMateria && (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          <NotebookPen className="size-12 text-muted-foreground/40" />
          <p className="text-muted-foreground">Seleccioná una materia para comenzar.</p>
        </div>
      )}

      {tableData && (selectedPeriodo || isTodos) && (
        <MobileOrientationGuard>
        <CuadernoTabla
            key={`${selectedMateria!.id}:${isTodos ? '__todos__' : selectedPeriodo!.id}`}
            alumnos={tableData.alumnos}
            evalRefs={tableData.evalRefs}
            materiaId={selectedMateria!.id}
            periodoId={isTodos ? '__todos__' : selectedPeriodo!.id}
            periodoNombre={isTodos ? 'Todos' : selectedPeriodo!.nombre}
            periodos={periodos}
            todasDimensiones={tableData.allMaterialDims}
            todasUnidades={unidades.map(u => ({ id: u.id, nombre: u.nombre }))}
            closedPeriodoIds={tableData.closedPeriodoIds}
            evalsLibreta={tableData.evalsLibreta}
            notaAprobacion={tableData.notaAprobacion}
            observacionesMap={tableData.observacionesMap}
            asistenciaMap={tableData.asistenciaMap}
            conductaMap={tableData.conductaMap}
            slug={slug}
          />
        </MobileOrientationGuard>
      )}
    </div>
  )
}
