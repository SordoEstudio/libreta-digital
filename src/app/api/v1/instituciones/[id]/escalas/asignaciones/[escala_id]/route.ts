import { NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getSession, isSuperadmin } from '@/lib/auth'
import { noContent, Err } from '@/lib/api'

type Params = { params: Promise<{ id: string; escala_id: string }> }

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { id: institucion_id, escala_id } = await params
  const session = await getSession()
  if (!session) return Err.unauthorized()
  if (!isSuperadmin(session)) return Err.forbidden()

  const supabase = await createClient()

  const { error } = await supabase
    .from('institucion_escalas')
    .delete()
    .eq('institucion_id', institucion_id)
    .eq('escala_id', escala_id)

  if (error) return Err.server(error.message)

  return noContent()
}
