import { Construction } from 'lucide-react'
import { Card, PageHeader } from '@/components/ui'

export default function EmBreve({ titulo, etapa }: { titulo: string; etapa: number }) {
  return (
    <>
      <PageHeader title={titulo} />
      <Card className="flex flex-col items-center py-12 text-center">
        <Construction className="mb-3 size-10 text-amber-500" aria-hidden />
        <p className="font-semibold">Em construção</p>
        <p className="mt-1 text-sm text-slate-500">Esta tela chega na etapa {etapa}.</p>
      </Card>
    </>
  )
}
