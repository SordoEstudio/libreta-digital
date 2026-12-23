import { requireSession, isSuperadmin, hasRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { cn } from 'cn'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { BookMarked } from 'lucide-react'
import NuevaMateriaCatalogoSheet from '../materias/nueva-materia-catalogo-sheet'
import MateriasTabla from '../materias/materias-tabla'
import NuevaTemplateSheet from '../evaluaciones-institucionales/nueva-template-sheet'
import EditarTemplateSheet from '../evaluaciones-institucionales/editar-template-sheet'

type Props = {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ tab?: string }>
}

export default async function CatalogoPage({ params, searchParams }: Props) {
  const { slug } = await params
  const { tab } = await searchParams
  const activeTab = tab === 'evaluaciones' ? 'evaluaciones' : 'materias'

  const session = await requireSession()
  const supabase = await createClient()

  const { data: inst } = await supabase
    .from('instituciones')
    .select('id, termino_recuperatorio')
    .eq('slug', slug)
    .is('deleted_at', null)
    .single()

  if (!inst) {
    if (isSuperadmin(session)) redirect('/dashboard/instituciones')
    notFound()
  }
  if (!isSuperadmin(session) && !hasRole(session, inst.id, 'admin'))
    redirect(`/dashboard/${slug}`)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Catálogo académico</h1>
      </div>

      {/* Tab nav */}
      <nav className="flex border-b gap-0">
        <Link
          href={`/dashboard/${slug}/catalogo`}
          className={cn(
            'px-4 py-2 text-sm font-medium border-b-2 transition-colors',
            activeTab === 'materias'
              ? 'border-primary text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          )}
        >
          Materias
        </Link>
        <Link
          href={`/dashboard/${slug}/catalogo?tab=evaluaciones`}
          className={cn(
            'px-4 py-2 text-sm font-medium border-b-2 transition-colors',
            activeTab === 'evaluaciones'
              ? 'border-primary text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          )}
        >
          Ev. institucionales
        </Link>
      </nav>

      {activeTab === 'materias' ? (
        <MateriasTab instId={inst.id} slug={slug} />
      ) : (
        <EvaluacionesTab instId={inst.id} slug={slug} terminoRecuperatorio={inst.termino_recuperatorio ?? 'Recuperatorio'} />
      )}
    </div>
  )
}

async function MateriasTab({ instId, slug }: { instId: string; slug: string }) {
  const supabase = await createClient()

  const { data: catalogo } = await supabase
    .from('materias_catalogo')
    .select('id, nombre')
    .eq('institucion_id', instId)
    .is('deleted_at', null)
    .order('nombre')

  const { data: instancias } = await supabase
    .from('materias')
    .select('catalogo_id, cursos(nombre, deleted_at)')
    .eq('institucion_id', instId)
    .is('deleted_at', null)

  const instanciasPorCatalogo = new Map<string, string[]>()
  for (const m of instancias ?? []) {
    const curso = m.cursos as { nombre: string; deleted_at: string | null } | null
    if (!curso || curso.deleted_at) continue
    const existing = instanciasPorCatalogo.get(m.catalogo_id) ?? []
    existing.push(curso.nombre)
    instanciasPorCatalogo.set(m.catalogo_id, existing)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{catalogo?.length ?? 0} en el catálogo</p>
        <NuevaMateriaCatalogoSheet instId={instId} />
      </div>
      <MateriasTabla
        materias={(catalogo ?? []).map(entry => ({
          id: entry.id,
          nombre: entry.nombre,
          cursos: (instanciasPorCatalogo.get(entry.id) ?? []).sort((a, b) => a.localeCompare(b, 'es')),
        }))}
      />
    </div>
  )
}

async function EvaluacionesTab({ instId, slug, terminoRecuperatorio }: { instId: string; slug: string; terminoRecuperatorio: string }) {
  const supabase = await createClient()

  const TIPO_LABELS: Record<string, string> = {
    parcial: 'Parcial',
    nota_periodo: 'Nota de período',
    final: 'Final',
    recuperatorio: terminoRecuperatorio,
    tp: 'Trabajo práctico',
    concepto: 'Concepto',
  }

  const { data: periodosRaw } = await supabase
    .from('periodos')
    .select('*')
    .eq('institucion_id', instId)
    .is('deleted_at', null)
    .order('orden')

  const { data: añosActivos } = await supabase
    .from('años_lectivos')
    .select('id')
    .eq('institucion_id', instId)
    .eq('activo', true)
    .is('deleted_at', null)

  const activeAñoIds = new Set((añosActivos ?? []).map(a => a.id))
  const periodos = (periodosRaw ?? []).map(p => {
    const pr = p as { id: string; nombre: string; año_lectivo_id: string }
    return { id: pr.id, nombre: pr.nombre, isActive: activeAñoIds.has(pr.año_lectivo_id) }
  })

  const { data: templates } = await supabase
    .from('evaluaciones_template')
    .select('id, nombre, tipo, peso, orden, periodo_id, fecha, permite_recuperatorio, periodos(nombre, orden)')
    .eq('institucion_id', instId)
    .is('deleted_at', null)
    .order('orden')

  const templateIds = (templates ?? []).map(t => t.id)
  const countMap: Record<string, number> = {}
  if (templateIds.length > 0) {
    const { data: materiasActivas } = await supabase
      .from('materias')
      .select('id')
      .eq('institucion_id', instId)
      .is('deleted_at', null)

    const activaMateriaIds = (materiasActivas ?? []).map(m => m.id)
    if (activaMateriaIds.length > 0) {
      const { data: instances } = await supabase
        .from('evaluaciones')
        .select('template_id')
        .in('template_id', templateIds)
        .in('materia_id', activaMateriaIds)
        .is('deleted_at', null)
      for (const row of instances ?? []) {
        if (row.template_id) countMap[row.template_id] = (countMap[row.template_id] ?? 0) + 1
      }
    }
  }

  type Template = NonNullable<typeof templates>[number]
  const periodoMap = new Map<string, { nombre: string; templates: (Template & { instancias: number })[] }>()
  for (const t of templates ?? []) {
    const p = t.periodos as { nombre: string; orden: number } | null
    const pNombre = p?.nombre ?? 'Anual'
    const mapKey = t.periodo_id ?? '__anual__'
    if (!periodoMap.has(mapKey)) periodoMap.set(mapKey, { nombre: pNombre, templates: [] })
    periodoMap.get(mapKey)!.templates.push({ ...t, instancias: countMap[t.id] ?? 0 })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Plantillas que se propagan automáticamente a todas las materias
        </p>
        <NuevaTemplateSheet instId={instId} periodos={periodos} />
      </div>

      {periodoMap.size === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          <BookMarked className="size-12 text-muted-foreground/40" />
          <p className="text-muted-foreground">Sin plantillas. Creá la primera.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {Array.from(periodoMap.entries()).map(([periodoId, grupo]) => (
            <div key={periodoId}>
              <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                {grupo.nombre}
              </h2>
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nombre</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead className="w-24">Materias</TableHead>
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {grupo.templates.map(t => (
                      <TableRow key={t.id}>
                        <TableCell className="font-medium">{t.nombre}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{TIPO_LABELS[t.tipo] ?? t.tipo}</Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {t.instancias}
                        </TableCell>
                        <TableCell>
                          <EditarTemplateSheet
                            template={{
                              id: t.id,
                              nombre: t.nombre,
                              tipo: t.tipo,
                              periodo_id: t.periodo_id,
                              fecha: t.fecha ?? null,
                              peso: t.peso,
                              orden: t.orden,
                              permite_recuperatorio: t.permite_recuperatorio,
                            }}
                            instancias={t.instancias}
                            periodos={periodos}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
