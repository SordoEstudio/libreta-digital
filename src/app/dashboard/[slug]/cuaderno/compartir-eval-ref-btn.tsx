'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Share2, CheckCircle2, Loader2, AlertTriangle } from 'lucide-react'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog'

interface Props {
  evalRefId: string
  initialCompartida: boolean
  totalAlumnos: number
  alumnosConNota: number
}

export default function CompartirEvalRefBtn({ evalRefId, initialCompartida, totalAlumnos, alumnosConNota }: Props) {
  const router = useRouter()
  const [compartida, setCompartida] = useState(initialCompartida)
  const [loading, setLoading] = useState(false)

  if (compartida) {
    return (
      <span title="Compartida con responsables" className="inline-flex items-center justify-center p-0.5 text-emerald-500">
        <CheckCircle2 className="size-3" />
      </span>
    )
  }

  async function handleConfirm() {
    setLoading(true)
    const res = await fetch(`/api/v1/evaluaciones-referencia/${evalRefId}/compartir`, { method: 'POST' })
    setLoading(false)
    if (res.ok) {
      setCompartida(true)
      toast.success('Nota compartida con responsables')
      router.refresh()
    } else {
      toast.error('Error al compartir')
    }
  }

  const sinNota = totalAlumnos - alumnosConNota

  return (
    <AlertDialog>
      <AlertDialogTrigger
        onClick={e => e.stopPropagation()}
        disabled={loading}
        title="Compartir nota con responsables"
        className="inline-flex items-center justify-center rounded p-0.5 transition-colors text-muted-foreground/50 hover:text-muted-foreground hover:bg-muted/50 disabled:opacity-50"
      >
        {loading ? <Loader2 className="size-3 animate-spin" /> : <Share2 className="size-3" />}
      </AlertDialogTrigger>
      <AlertDialogContent onClick={e => e.stopPropagation()}>
        <AlertDialogHeader>
          <AlertDialogTitle>Compartir nota con responsables</AlertDialogTitle>
          <AlertDialogDescription>
            <span className="flex flex-col gap-3 text-sm text-muted-foreground">
              {sinNota > 0 && (
                <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                  <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                  <span>
                    {sinNota === totalAlumnos
                      ? 'Ningún alumno tiene nota cargada todavía.'
                      : `${sinNota} de ${totalAlumnos} alumnos aún no tienen nota cargada.`}
                  </span>
                </div>
              )}
              <p>
                Los responsables recibirán una notificación y podrán ver esta nota en la libreta de sus alumnos.
              </p>
              <span className="font-medium text-foreground">Esta acción no puede deshacerse.</span>
            </span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={e => e.stopPropagation()}>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={e => { e.stopPropagation(); handleConfirm() }}>
            Compartir
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
