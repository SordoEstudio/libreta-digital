import { NextRequest } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { getSession, isSuperadmin } from '@/lib/auth'
import { created, Err } from '@/lib/api'

const PostSchema = z.object({
  escala_id: z.string().uuid(),
})

type Params = { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, { params }: Params) {
  const { id: institucion_id } = await params
  const session = await getSession()
  if (!session) return Err.unauthorized()
  if (!isSuperadmin(session)) return Err.forbidden()

  const body = await request.json().catch(() => null)
  const parsed = PostSchema.safeParse(body)
  if (!parsed.success) return Err.validation(parsed.error.issues[0].message)

  const supabase = await createClient()

  const { error } = await supabase
    .from('institucion_escalas')
    .insert({ institucion_id, escala_id: parsed.data.escala_id })

  if (error) {
    if (error.code === '23505') return Err.conflict('Escala ya asignada a esta institución')
    return Err.server(error.message)
  }

  return created({ institucion_id, escala_id: parsed.data.escala_id })
}
