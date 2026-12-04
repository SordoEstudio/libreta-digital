'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Layers, Loader2, ChevronDown, ChevronRight } from 'lucide-react'
import { toast } from 'sonner'

interface Escala {
  id: string
  nombre: string
}

interface Props {
  instId: string
  instNombre: string
  escalas: Escala[]
  asignadas: string[]
}

export function EscalasInstitucionSheet({ instId, instNombre, escalas, asignadas }: Props) {
  const router = useRouter()
  const [expanded, setExpanded] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [asignadasLocal, setAsignadasLocal] = useState<string[]>(asignadas)

  const asignadasData = escalas.filter(e => asignadasLocal.includes(e.id))

  async function handleToggle(escalaId: string, checked: boolean) {
    setLoadingId(escalaId)
    if (checked) {
      const res = await fetch(`/api/v1/instituciones/${instId}/escalas/asignaciones`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ escala_id: escalaId }),
      })
      if (res.ok) {
        setAsignadasLocal(prev => [...prev, escalaId])
        router.refresh()
      } else {
        const json = await res.json().catch(() => ({}))
        toast.error(json.error?.message ?? 'Error al asignar')
      }
    } else {
      const res = await fetch(`/api/v1/instituciones/${instId}/escalas/asignaciones/${escalaId}`, {
        method: 'DELETE',
      })
      if (res.ok) {
        setAsignadasLocal(prev => prev.filter(id => id !== escalaId))
        router.refresh()
      } else {
        const json = await res.json().catch(() => ({}))
        toast.error(json.error?.message ?? 'Error al desasignar')
      }
    }
    setLoadingId(null)
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        <button
          onClick={() => setExpanded(v => !v)}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors w-fit"
        >
          {expanded
            ? <ChevronDown className="size-3.5" />
            : <ChevronRight className="size-3.5" />}
          <Layers className="size-3.5" />
          <span>{asignadasLocal.length} {asignadasLocal.length === 1 ? 'escala' : 'escalas'}</span>
        </button>

        {expanded && (
          <div className="pl-7 flex flex-col gap-0.5">
            {asignadasData.length === 0 ? (
              <span className="text-xs text-muted-foreground">Sin escalas asignadas</span>
            ) : (
              asignadasData.map(e => (
                <span key={e.id} className="text-xs text-muted-foreground">{e.nombre}</span>
              ))
            )}
            <button
              onClick={() => setSheetOpen(true)}
              className="text-xs text-primary hover:underline text-left mt-0.5 w-fit"
            >
              Editar…
            </button>
          </div>
        )}
      </div>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{instNombre}</SheetTitle>
          </SheetHeader>
          <div className="flex flex-col gap-4 mt-6 px-4">
            <p className="text-sm text-muted-foreground">
              Escalas globales disponibles para esta institución
            </p>
            {escalas.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin escalas globales creadas.</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {escalas.map(e => (
                  <label
                    key={e.id}
                    className="flex items-center gap-3 rounded-md border px-3 py-2.5 cursor-pointer hover:bg-accent/50 transition-colors"
                  >
                    {loadingId === e.id ? (
                      <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
                    ) : (
                      <Checkbox
                        checked={asignadasLocal.includes(e.id)}
                        onCheckedChange={v => handleToggle(e.id, !!v)}
                        disabled={!!loadingId}
                      />
                    )}
                    <span className="text-sm">{e.nombre}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
