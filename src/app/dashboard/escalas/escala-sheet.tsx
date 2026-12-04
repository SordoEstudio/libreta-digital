'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Loader2, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

type Valor = { codigo: string; label: string; orden: number; aprobado: boolean }

function ValorRow({
  valor,
  onChange,
  onRemove,
}: {
  valor: Valor
  onChange: (v: Valor) => void
  onRemove: () => void
}) {
  return (
    <div className="flex items-center gap-2">
      <Input
        placeholder="Código"
        value={valor.codigo}
        onChange={e => onChange({ ...valor, codigo: e.target.value })}
        className="w-20 shrink-0"
      />
      <Input
        placeholder="Etiqueta"
        value={valor.label}
        onChange={e => onChange({ ...valor, label: e.target.value })}
        className="flex-1"
      />
      <div className="flex items-center gap-1.5 shrink-0">
        <Checkbox
          checked={valor.aprobado}
          onCheckedChange={v => onChange({ ...valor, aprobado: !!v })}
          id={`aprobado-${valor.orden}`}
        />
        <label htmlFor={`aprobado-${valor.orden}`} className="text-xs text-muted-foreground cursor-pointer">
          Aprueba
        </label>
      </div>
      <Button variant="ghost" size="icon" className="size-7 shrink-0" type="button" onClick={onRemove}>
        <Trash2 className="size-3.5" />
      </Button>
    </div>
  )
}

export function NuevaEscalaSheet() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [nombre, setNombre] = useState('')
  const [valores, setValores] = useState<Valor[]>([
    { codigo: '', label: '', orden: 1, aprobado: true },
  ])

  function addValor() {
    setValores(v => [...v, { codigo: '', label: '', orden: v.length + 1, aprobado: true }])
  }

  function updateValor(i: number, v: Valor) {
    setValores(prev => prev.map((val, idx) => idx === i ? v : val))
  }

  function removeValor(i: number) {
    setValores(prev => prev.filter((_, idx) => idx !== i).map((v, idx) => ({ ...v, orden: idx + 1 })))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!nombre.trim() || valores.some(v => !v.codigo.trim() || !v.label.trim())) {
      toast.error('Completá todos los campos')
      return
    }
    setLoading(true)
    const res = await fetch('/api/v1/escalas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre, valores }),
    })
    setLoading(false)
    if (res.ok) {
      toast.success('Escala creada')
      setOpen(false)
      setNombre('')
      setValores([{ codigo: '', label: '', orden: 1, aprobado: true }])
      router.refresh()
    } else {
      const json = await res.json().catch(() => ({}))
      toast.error(json.error?.message ?? 'Error al crear escala')
    }
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus data-icon="inline-start" />
        Nueva escala
      </Button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Nueva escala global</SheetTitle>
          </SheetHeader>
          <form onSubmit={handleSubmit} className="flex flex-col gap-4 mt-6 px-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ne-nombre">Nombre *</Label>
              <Input
                id="ne-nombre"
                value={nombre}
                onChange={e => setNombre(e.target.value)}
                placeholder="Ej: Numérica 1-10"
                required
              />
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label>Valores (de mayor a menor)</Label>
                <Button type="button" variant="ghost" size="sm" onClick={addValor}>
                  <Plus className="size-3.5 mr-1" />
                  Agregar
                </Button>
              </div>
              {valores.map((v, i) => (
                <ValorRow key={i} valor={v} onChange={val => updateValor(i, val)} onRemove={() => removeValor(i)} />
              ))}
            </div>

            <Button type="submit" disabled={loading} className="mt-2">
              {loading && <Loader2 data-icon="inline-start" className="animate-spin" />}
              Crear escala
            </Button>
          </form>
        </SheetContent>
      </Sheet>
    </>
  )
}
