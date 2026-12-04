'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Building2, Loader2 } from 'lucide-react'
import { toast } from 'sonner'

interface Institucion {
  id: string
  nombre: string
}

interface Props {
  escalaId: string
  escalaNombre: string
  instituciones: Institucion[]
  asignadas: string[]
}

export function AsignarEscalaSheet({ escalaId, escalaNombre, instituciones, asignadas }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [asignadasLocal, setAsignadasLocal] = useState<string[]>(asignadas)

  async function handleToggle(instId: string, checked: boolean) {
    setLoadingId(instId)
    if (checked) {
      const res = await fetch(`/api/v1/instituciones/${instId}/escalas/asignaciones`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ escala_id: escalaId }),
      })
      if (res.ok) {
        setAsignadasLocal(prev => [...prev, instId])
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
        setAsignadasLocal(prev => prev.filter(id => id !== instId))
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
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Building2 className="size-3.5 mr-1.5" />
        Instituciones
      </Button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{escalaNombre}</SheetTitle>
          </SheetHeader>
          <div className="flex flex-col gap-4 mt-6 px-4">
            <p className="text-sm text-muted-foreground">
              Instituciones que pueden usar esta escala
            </p>
            {instituciones.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin instituciones registradas.</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {instituciones.map(inst => (
                  <label
                    key={inst.id}
                    className="flex items-center gap-3 rounded-md border px-3 py-2.5 cursor-pointer hover:bg-accent/50 transition-colors"
                  >
                    {loadingId === inst.id ? (
                      <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
                    ) : (
                      <Checkbox
                        checked={asignadasLocal.includes(inst.id)}
                        onCheckedChange={v => handleToggle(inst.id, !!v)}
                        disabled={!!loadingId}
                      />
                    )}
                    <span className="text-sm">{inst.nombre}</span>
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
