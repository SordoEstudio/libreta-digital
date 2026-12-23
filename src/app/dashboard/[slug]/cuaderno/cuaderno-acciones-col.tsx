import EditarEvalRefSheet from '@/components/eval-ref/editar-eval-ref-sheet'
import CompartirEvalRefBtn from './compartir-eval-ref-btn'

interface EvalRefMeta {
  id: string
  nombre: string
  tipo: 'numerica' | 'conceptual'
  periodoId: string | null
  dimensionIds: string[]
  unidadIds: string[]
  compartidaAt: string | null
}

interface Periodo { id: string; nombre: string; orden: number }
interface Dimension { id: string; nombre: string; orden: number }
interface Unidad { id: string; nombre: string }

interface Props {
  evalRef: EvalRefMeta
  periodos: Periodo[]
  dimensiones: Dimension[]
  unidades: Unidad[]
  totalAlumnos: number
  alumnosConNota: number
}

export default function CuadernoAccionesCol({ evalRef, periodos, dimensiones, unidades, totalAlumnos, alumnosConNota }: Props) {
  return (
    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
      <CompartirEvalRefBtn
        evalRefId={evalRef.id}
        initialCompartida={!!evalRef.compartidaAt}
        totalAlumnos={totalAlumnos}
        alumnosConNota={alumnosConNota}
      />
      <EditarEvalRefSheet
        evalRefId={evalRef.id}
        initialNombre={evalRef.nombre}
        initialTipo={evalRef.tipo}
        initialFecha={null}
        initialPeriodoId={evalRef.periodoId}
        initialDimensionIds={evalRef.dimensionIds}
        initialUnidadIds={evalRef.unidadIds}
        periodos={periodos}
        dimensiones={dimensiones}
        unidades={unidades}
      />
    </div>
  )
}
