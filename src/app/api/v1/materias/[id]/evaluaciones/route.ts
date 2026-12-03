import { NextRequest } from 'next/server'
import { z } from 'zod'
import { zId } from '@/lib/validators'
import { createClient } from '@/lib/supabase/server'
import { getSession, isSuperadmin, hasAnyRole } from '@/lib/auth'
import { ok, created, Err } from '@/lib/api'
import { isCerradoParaCurso } from '@/lib/cierre-periodo'

const CreateSchema = z.object({
  nombre: z.string().min(1),
  tipo: z.enum(['parcial', 'evaluacion', 'calificacion', 'nota_integradora', 'nota_periodo', 'final', 'recuperatorio', 'tp', 'concepto']),
  peso: z.number().positive().default(1),
  orden: z.number().int().positive().default(1),
  periodo_id: zId().optional().nullable(),
  fecha: z.string().date().optional().nullable(),
  permite_recuperatorio: z.boolean().default(false),
  dimension_ids: z.array(zId()).optional(),
})

type Params = { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, { params }: Params) {
  const { id: materia_id } = await params
  const session = await getSession()
  if (!session) return Err.unauthorized()

  const supabase = await createClient()
  const { data: materia } = await supabase
    .from('materias')
    .select('institucion_id')
    .eq('id', materia_id)
    .is('deleted_at', null)
    .single()

  if (!materia) return Err.notFound('Materia no encontrada')
  if (!isSuperadmin(session) && !hasAnyRole(session, materia.institucion_id, ['admin', 'docente']))
    return Err.forbidden()

  const { data, error } = await supabase
    .from('evaluaciones')
    .select('id, nombre, tipo, peso, orden, periodo_id, created_at, periodos(id, nombre), evaluacion_dimensiones(dimension_id)')
    .eq('materia_id', materia_id)
    .is('deleted_at', null)
    .order('orden', { ascending: true })

  if (error) return Err.server(error.message)
  return ok(data)
}

export async function POST(request: NextRequest, { params }: Params) {
  const { id: materia_id } = await params
  const session = await getSession()
  if (!session) return Err.unauthorized()

  const supabase = await createClient()
  const { data: materia } = await supabase
    .from('materias')
    .select('institucion_id, curso_id')
    .eq('id', materia_id)
    .is('deleted_at', null)
    .single()

  if (!materia) return Err.notFound('Materia no encontrada')
  if (!isSuperadmin(session) && !hasAnyRole(session, materia.institucion_id, ['admin', 'docente']))
    return Err.forbidden()

  const body = await request.json().catch(() => null)
  const parsed = CreateSchema.safeParse(body)
  if (!parsed.success) return Err.validation(parsed.error.issues[0].message)

  // Resolve null periodo_id → annual period for this materia's año_lectivo
  let resolvedPeriodoId: string | null = parsed.data.periodo_id ?? null
  if (!resolvedPeriodoId) {
    const { data: curso } = await supabase
      .from('cursos')
      .select('*')
      .eq('id', materia.curso_id)
      .is('deleted_at', null)
      .single()
    const cursoTyped = curso as { año_lectivo_id: string } | null
    if (cursoTyped) {
      const { data: periodoAnual } = await supabase
        .from('periodos')
        .select('id, cerrado_at')
        .eq('año_lectivo_id', cursoTyped.año_lectivo_id)
        .eq('tipo', 'anual')
        .is('deleted_at', null)
        .single()
      if (periodoAnual) resolvedPeriodoId = periodoAnual.id
    }
  }
  if (!resolvedPeriodoId) return Err.server('No se encontró período anual para esta materia')

  if (resolvedPeriodoId) {
    const { data: periodo } = await supabase
      .from('periodos')
      .select('cerrado_at')
      .eq('id', resolvedPeriodoId)
      .is('deleted_at', null)
      .single()
    const { data: cierreOverride } = await supabase
      .from('periodo_cierre_cursos')
      .select('cerrado_at, publicado_at, abierto_at')
      .eq('periodo_id', resolvedPeriodoId)
      .eq('curso_id', materia.curso_id)
      .maybeSingle()
    if (isCerradoParaCurso(periodo?.cerrado_at ?? null, cierreOverride)) return Err.conflict('Período cerrado')
  }

  const { data, error } = await supabase
    .from('evaluaciones')
    .insert({
      materia_id,
      institucion_id: materia.institucion_id,
      nombre: parsed.data.nombre,
      tipo: parsed.data.tipo,
      peso: parsed.data.peso,
      orden: parsed.data.orden,
      permite_recuperatorio: parsed.data.permite_recuperatorio,
      periodo_id: resolvedPeriodoId,
      ...(parsed.data.fecha ? { fecha: parsed.data.fecha } : {}),
    })
    .select('id, nombre, tipo, peso, orden, periodo_id, fecha, created_at')
    .single()

  if (error) return Err.server(error.message)

  if (parsed.data.dimension_ids?.length) {
    await supabase.from('evaluacion_dimensiones').insert(
      parsed.data.dimension_ids.map(did => ({ evaluacion_id: data.id, dimension_id: did }))
    )
  }

  return created(data)
}
