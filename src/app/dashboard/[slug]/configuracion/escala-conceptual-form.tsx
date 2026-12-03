'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'

type Valor = { codigo: string; label: string; orden: number }
type EscalaOpcion = { id: string; nombre: string; valores: Valor[] }

interface Props {
  instId: string
  escalas: EscalaOpcion[]
  currentEscalaId: string | null
  currentAprobacion: string | null
}

export default function EscalaConceptualForm({ instId, escalas, currentEscalaId, currentAprobacion }: Props) {
  const router = useRouter()
  const [escalaId, setEscalaId] = useState(currentEscalaId ?? '')
  const [aprobacion, setAprobacion] = useState(currentAprobacion ?? '')
  const [loading, setLoading] = useState(false)

  const selectedEscala = escalas.find(e => e.id === escalaId)
  const sortedValores = selectedEscala
    ? [...selectedEscala.valores].sort((a, b) => a.orden - b.orden)
    : []

  const changed = escalaId !== (currentEscalaId ?? '') || aprobacion !== (currentAprobacion ?? '')

  async function handleSave() {
    setLoading(true)
    const res = await fetch(`/api/v1/instituciones/${instId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        escala_conceptual_id: escalaId || null,
        concepto_aprobacion:  aprobacion || null,
      }),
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

  const aprobacionOrden = sortedValores.find(v => v.codigo === aprobacion)?.orden
  const aprobadas = aprobacionOrden !== undefined
    ? sortedValores.filter(v => v.orden <= aprobacionOrden).map(v => v.label).join(', ')
    : null

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2 items-center">
        <Select value={escalaId} onValueChange={v => { setEscalaId(v ?? ''); setAprobacion('') }}>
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

        {selectedEscala && (
          <Select value={aprobacion} onValueChange={v => setAprobacion(v ?? '')}>
            <SelectTrigger className="w-52">
              <SelectValue placeholder="Mínimo para aprobar" />
            </SelectTrigger>
            <SelectContent>
              {sortedValores.map(v => (
                <SelectItem key={v.codigo} value={v.codigo}>{v.label} ({v.codigo})</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <Button
          size="sm"
          onClick={handleSave}
          disabled={loading || !changed || (!!escalaId && !aprobacion)}
        >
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
