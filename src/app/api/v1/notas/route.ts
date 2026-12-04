import { NextRequest } from 'next/server'
import { z } from 'zod'
import { zId } from '@/lib/validators'
import { createClient } from '@/lib/supabase/server'
import { getSession, isSuperadmin, hasAnyRole } from '@/lib/auth'
import { created, Err } from '@/lib/api'

const CreateSchema = z.object({
  evaluacion_id: zId(),
  alumno_id: zId(),
  valor_numerico: z.number().optional(),
  valor_literal: z.string().optional(),
  observacion: z.string().optional(),
}).refine(d => d.valor_numerico !== undefined || d.valor_literal !== undefined, {
  message: 'Se requiere valor_numerico o valor_literal',
})

export async function POST(request: NextRequest) {
  const session = await getSession()
  if (!session) return Err.unauthorized()
  if (!session.persona_id) return Err.forbidden()

  const body = await request.json().catch(() => null)
  const parsed = CreateSchema.safeParse(body)
  if (!parsed.success) return Err.validation(parsed.error.issues[0].message)

  const supabase = await createClient()
  const { data: evaluacion } = await supabase
    .from('evaluaciones')
    .select('id, nombre, tipo, institucion_id')
    .eq('id', parsed.data.evaluacion_id)
    .single()

  if (!evaluacion) return Err.notFound('Evaluación no encontrada')
  if (!isSuperadmin(session) && !hasAnyRole(session, evaluacion.institucion_id, ['admin', 'docente'])) return Err.forbidden()

  const { data: alumno } = await supabase
    .from('alumnos')
    .select('nombre')
    .eq('id', parsed.data.alumno_id)
    .single()

  const { data, error } = await supabase
    .from('notas')
    .insert({
      evaluacion_id: parsed.data.evaluacion_id,
      alumno_id: parsed.data.alumno_id,
      valor_numerico: parsed.data.valor_numerico ?? null,
      valor_literal: parsed.data.valor_literal ?? null,
      observacion: parsed.data.observacion,
      institucion_id: evaluacion.institucion_id,
      docente_id: session.persona_id,
    })
    .select('id, valor_numerico, valor_literal, alumno_id, evaluacion_id')
    .single()

  if (error?.code === '23505') return Err.conflict('Ya existe una nota para este alumno en esta evaluación')
  if (error) return Err.server(error.message)

  return created(data)
}
