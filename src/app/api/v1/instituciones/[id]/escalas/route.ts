import { NextRequest } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { getSession, isSuperadmin, hasRole, hasAnyRole } from '@/lib/auth'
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

type Params = { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, { params }: Params) {
  const { id: institucion_id } = await params
  const session = await getSession()
  if (!session) return Err.unauthorized()
  if (!isSuperadmin(session) && !hasAnyRole(session, institucion_id, ['admin', 'docente']))
    return Err.forbidden()

  const supabase = await createClient()

  // Own institution scales
  const { data: own, error: ownError } = await supabase
    .from('escalas')
    .select('id, nombre, activa, escala_valores(id, codigo, label, orden, aprobado)')
    .eq('institucion_id', institucion_id)
    .eq('activa', true)
    .order('nombre')

  if (ownError) return Err.server(ownError.message)

  // Global templates assigned to this institution
  const { data: assigned, error: assignedError } = await supabase
    .from('institucion_escalas')
    .select('escalas(id, nombre, activa, escala_valores(id, codigo, label, orden, aprobado))')
    .eq('institucion_id', institucion_id)

  if (assignedError) return Err.server(assignedError.message)

  const ownFormatted = (own ?? []).map(e => ({
    id: e.id,
    nombre: e.nombre,
    activa: e.activa,
    esGlobal: false,
    valores: (e.escala_valores ?? []).sort((a, b) => a.orden - b.orden),
  }))

  const globalFormatted = (assigned ?? [])
    .map(a => a.escalas)
    .filter(Boolean)
    .map(e => ({
      id: e!.id,
      nombre: e!.nombre,
      activa: e!.activa,
      esGlobal: true,
      valores: (e!.escala_valores ?? []).sort((a, b) => a.orden - b.orden),
    }))

  return ok([...ownFormatted, ...globalFormatted])
}

export async function POST(request: NextRequest, { params }: Params) {
  const { id: institucion_id } = await params
  const session = await getSession()
  if (!session) return Err.unauthorized()
  if (!isSuperadmin(session) && !hasRole(session, institucion_id, 'admin')) return Err.forbidden()

  const body = await request.json().catch(() => null)
  const parsed = CreateSchema.safeParse(body)
  if (!parsed.success) return Err.validation(parsed.error.issues[0].message)

  const supabase = await createClient()

  const { data: escala, error } = await supabase
    .from('escalas')
    .insert({ nombre: parsed.data.nombre, institucion_id })
    .select('id, nombre, activa')
    .single()

  if (error) return Err.server(error.message)

  const { error: vError } = await supabase
    .from('escala_valores')
    .insert(parsed.data.valores.map(v => ({ ...v, escala_id: escala.id })))

  if (vError) return Err.server(vError.message)

  return created({ ...escala, esGlobal: false, valores: parsed.data.valores })
}
