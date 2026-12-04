import { requireSession, isSuperadmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { NuevaEscalaSheet } from './escala-sheet'
import { AsignarEscalaSheet } from './asignar-escala-sheet'

export default async function EscalasPage() {
  const session = await requireSession()
  if (!isSuperadmin(session)) redirect('/dashboard')

  const supabase = await createClient()

  const [{ data: escalas }, { data: instituciones }, { data: asignaciones }] = await Promise.all([
    supabase
      .from('escalas')
      .select('id, nombre, activa, escala_valores(codigo, label, orden, aprobado)')
      .is('institucion_id', null)
      .order('nombre'),
    supabase
      .from('instituciones')
      .select('id, nombre')
      .is('deleted_at', null)
      .order('nombre'),
    supabase
      .from('institucion_escalas')
      .select('escala_id, institucion_id'),
  ])

  const instList = instituciones ?? []

  const asignMap = new Map<string, string[]>()
  for (const a of asignaciones ?? []) {
    const prev = asignMap.get(a.escala_id) ?? []
    asignMap.set(a.escala_id, [...prev, a.institucion_id])
  }

  const list = (escalas ?? []).map(e => ({
    ...e,
    valores: (e.escala_valores ?? []).sort((a, b) => a.orden - b.orden),
    asignadasIds: asignMap.get(e.id) ?? [],
  }))

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Escalas globales</h1>
          <p className="text-sm text-muted-foreground">Plantillas disponibles para todas las instituciones</p>
        </div>
        <NuevaEscalaSheet />
      </div>

      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground py-10 text-center">Sin escalas globales aún.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map(e => {
            const asignadasNombres = instList.filter(i => e.asignadasIds.includes(i.id))
            return (
              <div key={e.id} className="rounded-lg border p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium truncate">{e.nombre}</span>
                  {!e.activa && <Badge variant="secondary">Inactiva</Badge>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {e.valores.map(v => (
                    <span
                      key={v.codigo}
                      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                        v.aprobado
                          ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400'
                          : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                      }`}
                    >
                      {v.label}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  {e.valores.filter(v => v.aprobado).map(v => v.label).join(', ')} aprueba
                </p>

                <div className="border-t pt-3 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex flex-wrap gap-1 min-w-0">
                    {asignadasNombres.length === 0 ? (
                      <span className="text-xs text-muted-foreground">Sin instituciones asignadas</span>
                    ) : (
                      asignadasNombres.map(i => (
                        <Badge key={i.id} variant="secondary" className="text-xs">{i.nombre}</Badge>
                      ))
                    )}
                  </div>
                  <AsignarEscalaSheet
                    escalaId={e.id}
                    escalaNombre={e.nombre}
                    instituciones={instList}
                    asignadas={e.asignadasIds}
                  />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
