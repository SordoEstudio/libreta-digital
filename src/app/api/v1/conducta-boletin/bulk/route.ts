import { NextRequest } from 'next/server'
import { z } from 'zod'
import { zId } from '@/lib/validators'
import { createClient } from '@/lib/supabase/server'
import { getSession, isSuperadmin, hasAnyRole, hasRole } from '@/lib/auth'
import { ok, Err } from '@/lib/api'

const RegistroSchema = z.object({
  alumno_id: zId(),
  valor:     z.string().max(100),
})

const BulkSchema = z.object({
  periodo_id: zId(),
  conductas:  z.array(RegistroSchema).min(1),
})

export async function POST(request: NextRequest) {
  const session = await getSession()
  if (!session) return Err.unauthorized()

  const body = await request.json().catch(() => null)
  const parsed = BulkSchema.safeParse(body)
  if (!parsed.success) return Err.validation(parsed.error.issues[0].message)

  const supabase = await createClient()

  // Resolve institution via first alumno
  const firstAlumnoId = parsed.data.conductas[0].alumno_id
  const { data: alumno } = await supabase
    .from('alumnos')
    .select('id, institucion_id')
    .eq('id', firstAlumnoId)
    .is('deleted_at', null)
    .maybeSingle()

  if (!alumno) return Err.notFound('Alumno no encontrado')

  const isAdmin = isSuperadmin(session) || hasRole(session, alumno.institucion_id, 'admin')

  if (!isAdmin) {
    if (!hasAnyRole(session, alumno.institucion_id, ['docente'])) return Err.forbidden()
    if (!session.persona_id) return Err.forbidden()
  }

  const now = new Date().toISOString()

  // Split into upserts and deletes
  const toUpsert = parsed.data.conductas
    .filter(c => c.valor.trim() !== '')
    .map(c => ({
      alumno_id:  c.alumno_id,
      periodo_id: parsed.data.periodo_id,
      valor:      c.valor.trim(),
      autor_id:   session.persona_id ?? null,
      updated_at: now,
    }))

  const toDelete = parsed.data.conductas
    .filter(c => c.valor.trim() === '')
    .map(c => c.alumno_id)

  if (toUpsert.length > 0) {
    const { error } = await supabase
      .from('conducta_boletin')
      .upsert(toUpsert, { onConflict: 'alumno_id,periodo_id' })
    if (error) return Err.server(error.message)
  }

  if (toDelete.length > 0) {
    const { error } = await supabase
      .from('conducta_boletin')
      .delete()
      .in('alumno_id', toDelete)
      .eq('periodo_id', parsed.data.periodo_id)
    if (error) return Err.server(error.message)
  }

  return ok({ upserted: toUpsert.length, deleted: toDelete.length })
}
