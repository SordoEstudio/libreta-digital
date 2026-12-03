'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Loader2, PlusCircle } from 'lucide-react'
import { toast } from 'sonner'

interface Props {
  plantillaId: string
  plantillaNombre: string
}

export default function SumarPlantillaTodas({ plantillaId, plantillaNombre }: Props) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)

  async function handleSumar() {
    setLoading(true)
    const res = await fetch(`/api/v1/dimension-plantillas/${plantillaId}/sumar-todas`, {
      method: 'POST',
    })
    const json = await res.json().catch(() => ({}))
    setLoading(false)
    if (res.ok) {
      toast.success(`Dimensiones sumadas a ${json.data?.materias_actualizadas ?? 0} materia(s)`)
      router.refresh()
    } else {
      toast.error(json.error?.message ?? 'Error al sumar dimensiones')
    }
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            disabled={loading}
          />
        }
      >
        {loading
          ? <Loader2 data-icon="inline-start" className="animate-spin" />
          : <PlusCircle data-icon="inline-start" />}
        Sumar a todas las materias
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Sumar &quot;{plantillaNombre}&quot; a toda la institución</AlertDialogTitle>
          <AlertDialogDescription>
            Las dimensiones de esta plantilla se agregarán a todas las materias. Las dimensiones existentes no se modifican. Si una materia ya tiene una dimensión con el mismo nombre, se omite.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={handleSumar}>
            Confirmar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
