import { NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSession, isSuperadmin, hasAnyRole } from '@/lib/auth'
import { ok, Err } from '@/lib/api'

type Params = { params: Promise<{ ref_id: string }> }

export async function POST(_req: NextRequest, { params }: Params) {
  const { ref_id } = await params
  const session = await getSession()
  if (!session) return Err.unauthorized()

  const supabase = await createClient()
  const { data: evRef } = await supabase
    .from('evaluaciones_referencia')
    .select('id, nombre, materia_id, institucion_id, compartida_at, materias(materias_catalogo(nombre), curso_id)')
    .eq('id', ref_id)
    .is('deleted_at', null)
    .single()

  if (!evRef) return Err.notFound('Evaluación de referencia no encontrada')
  if (!isSuperadmin(session) && !hasAnyRole(session, evRef.institucion_id, ['admin', 'docente']))
    return Err.forbidden()

  if (evRef.compartida_at) return ok({ already_shared: true })

  const { error } = await supabase
    .from('evaluaciones_referencia')
    .update({ compartida_at: new Date().toISOString() })
    .eq('id', ref_id)

  if (error) return Err.server(error.message)

  // Create in-platform notifications for responsables of alumnos with notas
  const admin = createAdminClient()

  const { data: notasRef } = await admin
    .from('notas_referencia')
    .select('alumno_id')
    .eq('evaluacion_ref_id', ref_id)

  const alumnoIds = [...new Set((notasRef ?? []).map(n => n.alumno_id))]

  if (alumnoIds.length > 0) {
    const { data: responsables } = await admin
      .from('alumno_responsables')
      .select('persona_id')
      .in('alumno_id', alumnoIds)

    const materia = evRef.materias as { materias_catalogo: { nombre: string } | null; curso_id: string | null } | null
    const materiaNombre = materia?.materias_catalogo?.nombre ?? 'una materia'
    const evalNombre = evRef.nombre

    const personaIds = [...new Set((responsables ?? []).map(r => r.persona_id))]

    if (personaIds.length > 0) {
      await admin.from('notificaciones').insert(
        personaIds.map(persona_id => ({
          persona_id,
          institucion_id: evRef.institucion_id,
          tipo: 'nota_referencia_compartida',
          titulo: `Nueva nota compartida en ${materiaNombre}`,
          contenido: `Se compartieron los resultados de "${evalNombre}".`,
          metadata: { evaluacion_ref_id: ref_id, materia_nombre: materiaNombre },
        }))
      )
    }
  }

  return ok({ shared: true })
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { ref_id } = await params
  const session = await getSession()
  if (!session) return Err.unauthorized()

  const supabase = await createClient()
  const { data: evRef } = await supabase
    .from('evaluaciones_referencia')
    .select('id, institucion_id')
    .eq('id', ref_id)
    .is('deleted_at', null)
    .single()

  if (!evRef) return Err.notFound('Evaluación de referencia no encontrada')
  if (!isSuperadmin(session) && !hasAnyRole(session, evRef.institucion_id, ['admin', 'docente']))
    return Err.forbidden()

  const { error } = await supabase
    .from('evaluaciones_referencia')
    .update({ compartida_at: null })
    .eq('id', ref_id)

  if (error) return Err.server(error.message)
  return ok({ unshared: true })
}
