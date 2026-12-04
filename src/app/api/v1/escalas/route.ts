import { NextRequest } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { getSession, isSuperadmin } from '@/lib/auth'
import { ok, created, Err } from '@/lib/api'

const ValorSchema = z.object({
  codigo: z.string().min(1),
  label: z.string().min(1),
  orden: z.number().int(),
  aprobado: z.boolean(),
})

const CreateSchema = z.object({
  nombre: z.string().min(1),
  valores: z.array(ValorSchema).min(1),
})

export async function GET(_req: NextRequest) {
  const session = await getSession()
  if (!session) return Err.unauthorized()
  if (!isSuperadmin(session)) return Err.forbidden()

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('escalas')
    .select('id, nombre, activa, escala_valores(id, codigo, label, orden, aprobado)')
    .is('institucion_id', null)
    .order('nombre')

  if (error) return Err.server(error.message)

  const formatted = data.map(e => ({
    id: e.id,
    nombre: e.nombre,
    activa: e.activa,
    esGlobal: true,
    valores: (e.escala_valores ?? []).sort((a, b) => a.orden - b.orden),
  }))
  return ok(formatted)
}

export async function POST(request: NextRequest) {
  const session = await getSession()
  if (!session) return Err.unauthorized()
  if (!isSuperadmin(session)) return Err.forbidden()

  const body = await request.json().catch(() => null)
  const parsed = CreateSchema.safeParse(body)
  if (!parsed.success) return Err.validation(parsed.error.issues[0].message)

  const supabase = await createClient()

  const { data: escala, error } = await supabase
    .from('escalas')
    .insert({ nombre: parsed.data.nombre })
    .select('id, nombre, activa')
    .single()

  if (error) return Err.server(error.message)

  const { error: vError } = await supabase
    .from('escala_valores')
    .insert(parsed.data.valores.map(v => ({ ...v, escala_id: escala.id })))

  if (vError) return Err.server(vError.message)

  return created({ ...escala, esGlobal: true, valores: parsed.data.valores })
}
