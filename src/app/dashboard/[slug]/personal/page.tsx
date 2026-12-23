import { requireSession, isSuperadmin, hasRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { cn } from 'cn'
import NuevoUsuarioSheet from '../usuarios/nuevo-usuario-sheet'
import UsuariosTabla from '../usuarios/usuarios-tabla'
import { EmptyState } from '@/components/ui/empty-state'
import { UserCog, UsersRound, GraduationCap } from 'lucide-react'
import NuevoAlumnoSheet from '../alumnos/nuevo-alumno-sheet'
import AlumnosTabla from '../alumnos/alumnos-tabla'

type Props = {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ tab?: string }>
}

const PERSONAL_ROLES = [
  { value: 'admin', label: 'Admin' },
  { value: 'docente', label: 'Docente' },
]

const RESPONSABLE_ROLES = [{ value: 'responsable', label: 'Responsable' }]

export default async function PersonalPage({ params, searchParams }: Props) {
  const { slug } = await params
  const { tab } = await searchParams
  const activeTab = tab === 'responsables' ? 'responsables' : tab === 'alumnos' ? 'alumnos' : 'personal'

  const session = await requireSession()
  const supabase = await createClient()

  const { data: inst } = await supabase
    .from('instituciones')
    .select('id, nombre')
    .eq('slug', slug)
    .is('deleted_at', null)
    .single()

  if (!inst) {
    if (isSuperadmin(session)) redirect('/dashboard/instituciones')
    notFound()
  }
  if (!isSuperadmin(session) && !hasRole(session, inst.id, 'admin')) redirect('/dashboard')

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Personas</h1>

      <nav className="flex border-b gap-0">
        <Link
          href={`/dashboard/${slug}/personal`}
          className={cn(
            'px-4 py-2 text-sm font-medium border-b-2 transition-colors',
            activeTab === 'personal'
              ? 'border-primary text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          )}
        >
          Personal
        </Link>
        <Link
          href={`/dashboard/${slug}/personal?tab=responsables`}
          className={cn(
            'px-4 py-2 text-sm font-medium border-b-2 transition-colors',
            activeTab === 'responsables'
              ? 'border-primary text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          )}
        >
          Responsables
        </Link>
        <Link
          href={`/dashboard/${slug}/personal?tab=alumnos`}
          className={cn(
            'px-4 py-2 text-sm font-medium border-b-2 transition-colors',
            activeTab === 'alumnos'
              ? 'border-primary text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          )}
        >
          Alumnos
        </Link>
      </nav>

      {activeTab === 'personal' && <PersonalTab instId={inst.id} slug={slug} />}
      {activeTab === 'responsables' && <ResponsablesTab instId={inst.id} slug={slug} />}
      {activeTab === 'alumnos' && <AlumnosTab instId={inst.id} slug={slug} />}
    </div>
  )
}

async function PersonalTab({ instId, slug }: { instId: string; slug: string }) {
  const admin = createAdminClient()

  const { data: memberships } = await admin
    .from('memberships')
    .select('rol, activo, personas(id, nombre, apellido, email, telefono, dni, direccion)')
    .eq('institucion_id', instId)
    .in('rol', ['admin', 'docente'])
    .order('rol')

  type PersonaCol = { id: string; nombre: string; apellido: string | null; email: string | null; telefono: string | null; dni: string | null; direccion: string | null } | null
  type ChipItem = { id: string; nombre: string }

  const personaIds = (memberships ?? []).map(m => (m.personas as PersonaCol)?.id).filter(Boolean) as string[]

  const pendienteSet = new Set<string>()
  const providerMap = new Map<string, string | null>()
  if (personaIds.length > 0) {
    const { data: loginStatus } = await admin.rpc('get_personas_login_status', { p_ids: personaIds })
    for (const row of loginStatus ?? []) {
      if (!row.has_logged_in) pendienteSet.add(row.persona_id)
      providerMap.set(row.persona_id, row.auth_provider ?? null)
    }
  }

  const docenteIds = (memberships ?? [])
    .filter(m => m.rol === 'docente')
    .map(m => (m.personas as PersonaCol)?.id).filter(Boolean) as string[]

  const materiasByDocente: Record<string, ChipItem[]> = {}
  if (docenteIds.length > 0) {
    const { data: asignaciones } = await admin
      .from('materia_docentes')
      .select('persona_id, materias(id, nombre)')
      .in('persona_id', docenteIds)
    for (const a of asignaciones ?? []) {
      const materia = a.materias as unknown as ChipItem | null
      if (!materia) continue
      if (!materiasByDocente[a.persona_id]) materiasByDocente[a.persona_id] = []
      materiasByDocente[a.persona_id].push(materia)
    }
  }

  const activos = (memberships ?? []).filter(m => m.activo).length

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{activos} miembros activos</p>
        <NuevoUsuarioSheet instId={instId} roles={PERSONAL_ROLES} />
      </div>
      {activos === 0 ? (
        <EmptyState
          icon={UserCog}
          title="Sin personal activo"
          description="Agregá el primer miembro del equipo."
          action={<NuevoUsuarioSheet instId={instId} roles={PERSONAL_ROLES} />}
        />
      ) : (
        <UsuariosTabla
          instId={instId}
          availableRoles={['admin', 'docente']}
          rolesEdicion={PERSONAL_ROLES}
          usuarios={(memberships ?? []).map(m => {
            const persona = m.personas as PersonaCol
            const id = persona?.id ?? ''
            return {
              personaId: id,
              nombre: persona?.nombre ?? '—',
              apellido: persona?.apellido ?? null,
              email: persona?.email ?? null,
              rol: m.rol,
              activo: m.activo,
              pendiente: pendienteSet.has(id),
              provider: providerMap.get(id) ?? null,
              telefono: persona?.telefono ?? null,
              dni: persona?.dni ?? null,
              direccion: persona?.direccion ?? null,
              alumnos: [],
              materias: materiasByDocente[id] ?? [],
            }
          })}
        />
      )}
    </div>
  )
}

async function ResponsablesTab({ instId, slug }: { instId: string; slug: string }) {
  const admin = createAdminClient()

  const { data: memberships } = await admin
    .from('memberships')
    .select('rol, activo, personas(id, nombre, apellido, email, telefono, dni, direccion)')
    .eq('institucion_id', instId)
    .in('rol', ['responsable'])

  type PersonaCol = { id: string; nombre: string; apellido: string | null; email: string | null; telefono: string | null; dni: string | null; direccion: string | null } | null
  type ChipItem = { id: string; nombre: string }

  const personaIds = (memberships ?? []).map(m => (m.personas as PersonaCol)?.id).filter(Boolean) as string[]

  const pendienteSet = new Set<string>()
  const providerMap = new Map<string, string | null>()
  if (personaIds.length > 0) {
    const { data: loginStatus } = await admin.rpc('get_personas_login_status', { p_ids: personaIds })
    for (const row of loginStatus ?? []) {
      if (!row.has_logged_in) pendienteSet.add(row.persona_id)
      providerMap.set(row.persona_id, row.auth_provider ?? null)
    }
  }

  const autoAlumnoIds = new Set<string>()
  if (personaIds.length > 0) {
    const { data: autoAlumnos } = await admin
      .from('alumnos')
      .select('id')
      .eq('institucion_id', instId)
      .in('persona_id', personaIds)
    for (const a of autoAlumnos ?? []) autoAlumnoIds.add(a.id)
  }

  const alumnosByResponsable: Record<string, ChipItem[]> = {}
  if (personaIds.length > 0) {
    const { data: relaciones } = await admin
      .from('alumno_responsables')
      .select('persona_id, alumnos(id, nombre)')
      .in('persona_id', personaIds)
    for (const r of relaciones ?? []) {
      const alumno = r.alumnos as ChipItem | null
      if (!alumno) continue
      if (!alumnosByResponsable[r.persona_id]) alumnosByResponsable[r.persona_id] = []
      alumnosByResponsable[r.persona_id].push({
        id: alumno.id,
        nombre: autoAlumnoIds.has(alumno.id) ? `${alumno.nombre} (auto)` : alumno.nombre,
      })
    }
  }

  const activos = (memberships ?? []).filter(m => m.activo).length

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{activos} responsables activos</p>
        <NuevoUsuarioSheet
          instId={instId}
          roles={RESPONSABLE_ROLES}
          buttonLabel="Nuevo responsable"
          sheetTitle="Nuevo responsable"
          submitLabel="Crear responsable"
        />
      </div>
      {activos === 0 ? (
        <EmptyState
          icon={UsersRound}
          title="Sin responsables activos"
          description="Agregá el primer responsable para vincular alumnos a sus familias."
          action={
            <NuevoUsuarioSheet
              instId={instId}
              roles={RESPONSABLE_ROLES}
              buttonLabel="Nuevo responsable"
              sheetTitle="Nuevo responsable"
              submitLabel="Crear responsable"
            />
          }
        />
      ) : (
        <UsuariosTabla
          instId={instId}
          availableRoles={['responsable']}
          rolesEdicion={RESPONSABLE_ROLES}
          usuarios={(memberships ?? []).map(m => {
            const persona = m.personas as PersonaCol
            const id = persona?.id ?? ''
            return {
              personaId: id,
              nombre: persona?.nombre ?? '—',
              apellido: persona?.apellido ?? null,
              email: persona?.email ?? null,
              rol: m.rol,
              activo: m.activo,
              pendiente: pendienteSet.has(id),
              provider: providerMap.get(id) ?? null,
              telefono: persona?.telefono ?? null,
              dni: persona?.dni ?? null,
              direccion: persona?.direccion ?? null,
              alumnos: alumnosByResponsable[id] ?? [],
              materias: [],
            }
          })}
        />
      )}
    </div>
  )
}

async function AlumnosTab({ instId, slug }: { instId: string; slug: string }) {
  const supabase = await createClient()
  const admin = createAdminClient()

  const { data: alumnos } = await supabase
    .from('alumnos')
    .select('id, nombre, apellido, activo, persona_id, alumno_inscripciones(curso_id, activo, deleted_at, cursos(nombre))')
    .eq('institucion_id', instId)
    .is('deleted_at', null)
    .order('apellido', { nullsFirst: false })
    .order('nombre')

  const alumnoIds = (alumnos ?? []).map(a => a.id)

  type RespRow = { persona_id: string; nombre: string; apellido: string | null; email: string | null; relacion: string | null }
  const responsablesMap = new Map<string, RespRow[]>()

  if (alumnoIds.length > 0) {
    const { data: allResp } = await admin
      .from('alumno_responsables')
      .select('alumno_id, persona_id, relacion, personas(nombre, apellido, email)')
      .in('alumno_id', alumnoIds)

    for (const r of allResp ?? []) {
      const personas = r.personas as { nombre: string; apellido?: string | null; email: string | null } | null
      const entry: RespRow = {
        persona_id: r.persona_id,
        relacion: r.relacion ?? null,
        nombre: personas?.nombre ?? '',
        apellido: personas?.apellido ?? null,
        email: personas?.email ?? null,
      }
      const existing = responsablesMap.get(r.alumno_id) ?? []
      existing.push(entry)
      responsablesMap.set(r.alumno_id, existing)
    }
  }

  const { data: añoActivo } = await supabase
    .from('años_lectivos')
    .select('id')
    .eq('institucion_id', instId)
    .eq('activo', true)
    .is('deleted_at', null)
    .single()

  const { data: cursosDisponibles } = añoActivo
    ? await supabase
        .from('cursos')
        .select('id, nombre')
        .eq('año_lectivo_id', añoActivo.id)
        .is('deleted_at', null)
        .order('nombre')
    : { data: null }

  type Inscripcion = { curso_id: string; activo: boolean; deleted_at: string | null; cursos: { nombre: string } | null }

  const alumnosData = (alumnos ?? []).map(alumno => {
    const inscripcion = ((alumno.alumno_inscripciones ?? []) as Inscripcion[])
      .find(i => i.activo && !i.deleted_at)
    return {
      id: alumno.id,
      nombre: alumno.nombre,
      apellido: alumno.apellido ?? null,
      activo: alumno.activo,
      persona_id: alumno.persona_id ?? null,
      cursoId: inscripcion?.curso_id ?? null,
      cursoNombre: inscripcion?.cursos?.nombre ?? null,
      responsables: responsablesMap.get(alumno.id) ?? [],
    }
  })

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{alumnosData.length} registrados</p>
        <NuevoAlumnoSheet instId={instId} cursos={cursosDisponibles ?? []} />
      </div>
      {alumnosData.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="Sin alumnos registrados"
          description="Agregá el primer alumno para empezar a gestionar la institución."
          action={<NuevoAlumnoSheet instId={instId} cursos={cursosDisponibles ?? []} />}
        />
      ) : (
        <AlumnosTabla
          alumnos={alumnosData}
          instId={instId}
          slug={slug}
          cursos={cursosDisponibles ?? []}
        />
      )}
    </div>
  )
}
