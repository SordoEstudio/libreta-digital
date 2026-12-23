'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Eye, EyeOff, Loader2 } from 'lucide-react'

interface Props {
  evalRefId: string
  initialCompartida: boolean
}

export default function CompartirEvalRefBtn({ evalRefId, initialCompartida }: Props) {
  const router = useRouter()
  const [compartida, setCompartida] = useState(initialCompartida)
  const [loading, setLoading] = useState(false)

  async function toggle(e: React.MouseEvent) {
    e.stopPropagation()
    setLoading(true)
    const method = compartida ? 'DELETE' : 'POST'
    const res = await fetch(`/api/v1/evaluaciones-referencia/${evalRefId}/compartir`, { method })
    setLoading(false)
    if (res.ok) {
      setCompartida(!compartida)
      toast.success(compartida ? 'Dejó de compartirse con responsables' : 'Nota compartida con responsables')
      router.refresh()
    } else {
      toast.error('Error al compartir')
    }
  }

  return (
    <button
      onClick={toggle}
      disabled={loading}
      title={compartida ? 'Dejar de compartir con responsables' : 'Compartir nota con responsables'}
      className={`inline-flex items-center justify-center rounded p-0.5 transition-colors ${
        compartida
          ? 'text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
          : 'text-muted-foreground/50 hover:text-muted-foreground hover:bg-muted/50'
      }`}
    >
      {loading
        ? <Loader2 className="size-3 animate-spin" />
        : compartida
          ? <Eye className="size-3" />
          : <EyeOff className="size-3" />
      }
    </button>
  )
}
