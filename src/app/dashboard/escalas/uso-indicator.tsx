'use client'

import { useState } from 'react'
import { Building2, ChevronDown, ChevronRight } from 'lucide-react'

interface Props {
  instituciones: { id: string; nombre: string }[]
}

export function UsoIndicator({ instituciones }: Props) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="flex flex-col gap-1">
      <button
        onClick={() => setExpanded(v => !v)}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors w-fit"
      >
        {expanded
          ? <ChevronDown className="size-3.5" />
          : <ChevronRight className="size-3.5" />}
        <Building2 className="size-3.5" />
        <span>{instituciones.length} {instituciones.length === 1 ? 'institución' : 'instituciones'}</span>
      </button>

      {expanded && (
        <div className="pl-7 flex flex-col gap-0.5">
          {instituciones.length === 0 ? (
            <span className="text-xs text-muted-foreground">Sin instituciones asignadas</span>
          ) : (
            instituciones.map(i => (
              <span key={i.id} className="text-xs text-muted-foreground">{i.nombre}</span>
            ))
          )}
        </div>
      )}
    </div>
  )
}
