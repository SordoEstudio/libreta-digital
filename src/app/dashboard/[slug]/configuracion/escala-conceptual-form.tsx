'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'

type Valor = { codigo: string; label: string; orden: number; aprobado: boolean }
type EscalaOpcion = { id: string; nombre: string; valores: Valor[] }

interface Props {
  instId: string
  escalas: EscalaOpcion[]
  currentEscalaId: string | null
}

export default function EscalaConceptualForm({ instId, escalas, currentEscalaId }: Props) {
  const router = useRouter()
  const [escalaId, setEscalaId] = useState(currentEscalaId ?? '')
  const [loading, setLoading] = useState(false)

  const selectedEscala = escalas.find(e => e.id === escalaId)
  const aprobadas = selectedEscala
    ? selectedEscala.valores.filter(v => v.aprobado).sort((a, b) => a.orden - b.orden).map(v => v.label).join(', ')
    : null

  const changed = escalaId !== (currentEscalaId ?? '')

  async function handleSave() {
    setLoading(true)
    const res = await fetch(`/api/v1/instituciones/${instId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ escala_conceptual_id: escalaId || null }),
    })
    setLoading(false)
    if (res.ok) {
      toast.success('Escala conceptual actualizada')
      router.refresh()
    } else {
      const json = await res.json().catch(() => ({}))
      toast.error(json.error?.message ?? 'Error al actualizar')
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2 items-center">
        <Select value={escalaId} onValueChange={v => setEscalaId(v ?? '')}>
          <SelectTrigger className="w-52">
            <SelectValue placeholder="Sin escala conceptual" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">Sin escala</SelectItem>
            {escalas.map(e => (
              <SelectItem key={e.id} value={e.id}>{e.nombre}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button size="sm" onClick={handleSave} disabled={loading || !changed}>
          {loading && <Loader2 data-icon="inline-start" className="animate-spin" />}
          Guardar
        </Button>
      </div>

      {aprobadas && (
        <p className="text-sm text-muted-foreground">
          Aprueban: {aprobadas}
        </p>
      )}
    </div>
  )
}
