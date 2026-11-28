/**
 * Cadastro de categorias e subcategorias: criar, editar, renomear,
 * arquivar/reativar, excluir (só se não estiver em uso), ícone e cor.
 */
import { useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Archive, ArchiveArrowUp, ChevronDown, ChevronRight, Pencil, Plus, Trash } from 'lucide-react'
import { useCategories } from '@/hooks/data'
import { useAuth } from '@/auth/AuthProvider'
import { supabase, mensagemErro } from '@/lib/supabase'
import { BUDGET_GROUPS, MODULES, type BudgetGroup, type Category, type CategoryModule } from '@/lib/types'
import { CATEGORY_COLORS, CATEGORY_ICONS } from '@/lib/icons'
import { cn } from '@/lib/cn'
import { Alert, Button, Card, Input, Modal, PageHeader, Select, Spinner, Switch } from '@/components/ui'
import { CategoryIcon } from '@/components/CategoryBadge'

type Draft = {
  id?: string
  parent_id: string | null
  module: CategoryModule
  name: string
  icon: string
  color: string
  budget_group: BudgetGroup | null
}

export default function Categorias() {
  const { data: cats, isLoading } = useCategories()
  const { household } = useAuth()
  const qc = useQueryClient()
  const [modulo, setModulo] = useState<CategoryModule>('casa')
  const [verArquivadas, setVerArquivadas] = useState(false)
  const [abertas, setAbertas] = useState<Set<string>>(new Set())
  const [draft, setDraft] = useState<Draft | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const { pais, filhos } = useMemo(() => {
    const doModulo = (cats ?? []).filter((c) => c.module === modulo && (verArquivadas || !c.archived))
    const filhos = new Map<string, Category[]>()
    doModulo.filter((c) => c.parent_id).forEach((c) => filhos.set(c.parent_id!, [...(filhos.get(c.parent_id!) ?? []), c]))
    return { pais: doModulo.filter((c) => !c.parent_id), filhos }
  }, [cats, modulo, verArquivadas])

  const invalidate = () => qc.invalidateQueries({ queryKey: ['categories'] })

  const salvar = useMutation({
    mutationFn: async (d: Draft) => {
      const row = {
        name: d.name.trim(), icon: d.icon, color: d.color, budget_group: modulo === 'renda' ? null : d.budget_group,
        ...(d.parent_id ? {} : { module: d.module }),
      }
      if (d.id) {
        const { error } = await supabase.from('categories').update(row).eq('id', d.id)
        if (error) throw error
      } else {
        const ordem = Math.max(0, ...(cats ?? []).map((c) => c.sort_order)) + 1
        const { error } = await supabase.from('categories').insert({
          ...row, household_id: household!.id, parent_id: d.parent_id, module: d.module,
          kind: d.module === 'renda' ? 'receita' : 'despesa', sort_order: ordem,
        })
        if (error) throw error
      }
    },
    onSuccess: () => { setDraft(null); invalidate() },
    onError: (e) => setErro(mensagemErro(e)),
  })

  const arquivar = useMutation({
    mutationFn: async (c: Category) => {
      const { error } = await supabase.from('categories').update({ archived: !c.archived }).eq('id', c.id)
      if (error) throw error
    },
    onSuccess: invalidate,
    onError: (e) => setErro(mensagemErro(e)),
  })

  const excluir = useMutation({
    mutationFn: async (c: Category) => {
      const { error } = await supabase.from('categories').delete().eq('id', c.id)
      if (error) throw error
    },
    onSuccess: () => { setDraft(null); invalidate() },
    onError: (e) => setErro(mensagemErro(e)),
  })

  const novo = (parent?: Category) => {
    setErro(null)
    setDraft({
      parent_id: parent?.id ?? null, module: modulo, name: '',
      icon: parent?.icon ?? 'tag', color: parent?.color ?? CATEGORY_COLORS[9],
      budget_group: parent?.budget_group ?? (modulo === 'renda' ? null : 'necessidade'),
    })
  }
  const editar = (c: Category) => {
    setErro(null)
    setDraft({ id: c.id, parent_id: c.parent_id, module: c.module, name: c.name, icon: c.icon, color: c.color, budget_group: c.budget_group })
  }
  const toggle = (id: string) => setAbertas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  return (
    <>
      <PageHeader
        title="Categorias"
        subtitle="Organize seus lançamentos. Itens em uso não podem ser excluídos, mas podem ser arquivados."
        actions={<Button onClick={() => novo()}><Plus className="size-4" /> Nova categoria</Button>}
      />

      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="tablist" aria-label="Módulos">
        {MODULES.map((m) => (
          <button
            key={m.id} role="tab" aria-selected={modulo === m.id} onClick={() => setModulo(m.id)}
            className={cn('min-h-10 shrink-0 rounded-full px-4 text-sm font-medium ring-1',
              modulo === m.id ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white text-slate-700 ring-slate-300 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700')}
          >{m.label}</button>
        ))}
      </div>

      {erro && !draft && <div className="mb-4"><Alert tone="error">{erro}</Alert></div>}

      <Card className="p-0 sm:p-0">
        <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <Switch label="Mostrar arquivadas" checked={verArquivadas} onChange={setVerArquivadas} />
        </div>
        {isLoading ? <Spinner /> : pais.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-slate-500">Nenhuma categoria neste módulo ainda.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {pais.map((p) => {
              const subs = filhos.get(p.id) ?? []
              const aberta = abertas.has(p.id)
              return (
                <li key={p.id}>
                  <div className={cn('flex items-center gap-2 px-2 py-2 sm:px-4', p.archived && 'opacity-50')}>
                    <button onClick={() => toggle(p.id)} className="flex size-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={aberta ? 'Recolher' : 'Expandir'} aria-expanded={aberta}>
                      {aberta ? <ChevronDown className="size-5" /> : <ChevronRight className="size-5" />}
                    </button>
                    <CategoryIcon icon={p.icon} color={p.color} />
                    <button onClick={() => toggle(p.id)} className="min-w-0 flex-1 text-left">
                      <p className="truncate font-medium">{p.name}{p.archived && ' (arquivada)'}</p>
                      <p className="text-xs text-slate-500">{subs.length} subcategoria{subs.length === 1 ? '' : 's'}{p.budget_group && ` · ${BUDGET_GROUPS.find((b) => b.id === p.budget_group)?.label}`}</p>
                    </button>
                    <Acoes c={p} onEdit={() => editar(p)} onArchive={() => arquivar.mutate(p)} />
                  </div>
                  {aberta && (
                    <ul className="bg-slate-50 pb-2 dark:bg-slate-950/40">
                      {subs.map((s) => (
                        <li key={s.id} className={cn('flex items-center gap-3 py-1.5 pr-2 pl-14 sm:pr-4 sm:pl-16', s.archived && 'opacity-50')}>
                          <CategoryIcon icon={s.icon} color={s.color} size="sm" />
                          <span className="min-w-0 flex-1 truncate text-sm">{s.name}{s.archived && ' (arquivada)'}</span>
                          <Acoes c={s} onEdit={() => editar(s)} onArchive={() => arquivar.mutate(s)} />
                        </li>
                      ))}
                      <li className="pt-1 pl-14 sm:pl-16">
                        <Button variant="ghost" className="min-h-9 text-brand-700 dark:text-brand-500" onClick={() => novo(p)}><Plus className="size-4" /> Subcategoria</Button>
                      </li>
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Modal
        open={!!draft} onClose={() => setDraft(null)}
        title={draft?.id ? 'Editar' : draft?.parent_id ? 'Nova subcategoria' : 'Nova categoria'}
        footer={draft && (
          <>
            {draft.id && <Button variant="ghost" className="mr-auto text-red-600" onClick={() => {
              const c = cats?.find((x) => x.id === draft.id)
              if (c && confirm(`Excluir "${c.name}"? Se estiver em uso, arquive em vez de excluir.`)) excluir.mutate(c)
            }}><Trash className="size-4" /> Excluir</Button>}
            <Button variant="secondary" onClick={() => setDraft(null)}>Cancelar</Button>
            <Button loading={salvar.isPending} disabled={!draft.name.trim()} onClick={() => { setErro(null); salvar.mutate(draft) }}>Salvar</Button>
          </>
        )}
      >
        {draft && (
          <div className="space-y-4">
            {erro && <Alert tone="error">{erro}</Alert>}
            {draft.parent_id && <p className="text-sm text-slate-500">Dentro de <strong>{cats?.find((c) => c.id === draft.parent_id)?.name}</strong></p>}
            <div className="flex items-end gap-3">
              <CategoryIcon icon={draft.icon} color={draft.color} />
              <div className="flex-1"><Input label="Nome" autoFocus maxLength={50} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></div>
            </div>
            {!draft.parent_id && draft.module !== 'renda' && (
              <Select label="Módulo" value={draft.module} onChange={(e) => setDraft({ ...draft, module: e.target.value as CategoryModule })}>
                {MODULES.filter((m) => m.id !== 'renda').map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </Select>
            )}
            {draft.module !== 'renda' && (
              <Select label="Tipo de gasto (regra 50/30/20)" value={draft.budget_group ?? ''} onChange={(e) => setDraft({ ...draft, budget_group: (e.target.value || null) as BudgetGroup | null })}>
                <option value="">Não classificar</option>
                {BUDGET_GROUPS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
              </Select>
            )}
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Cor</legend>
              <div className="flex flex-wrap gap-2">
                {CATEGORY_COLORS.map((cor) => (
                  <button key={cor} type="button" onClick={() => setDraft({ ...draft, color: cor })} aria-label={`Cor ${cor}`} aria-pressed={draft.color === cor}
                    className={cn('size-9 rounded-full ring-offset-2 dark:ring-offset-slate-900', draft.color === cor && 'ring-2 ring-slate-900 dark:ring-white')} style={{ backgroundColor: cor }} />
                ))}
                <label className="relative flex size-9 cursor-pointer items-center justify-center rounded-full ring-1 ring-slate-300 text-xs" title="Outra cor">
                  +<input type="color" value={draft.color} onChange={(e) => setDraft({ ...draft, color: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Escolher outra cor" />
                </label>
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Ícone</legend>
              <div className="grid max-h-52 grid-cols-7 gap-1.5 overflow-y-auto sm:grid-cols-9">
                {Object.entries(CATEGORY_ICONS).map(([nome, Icon]) => (
                  <button key={nome} type="button" onClick={() => setDraft({ ...draft, icon: nome })} aria-label={nome} aria-pressed={draft.icon === nome}
                    className={cn('flex aspect-square items-center justify-center rounded-lg', draft.icon === nome ? 'text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')}
                    style={draft.icon === nome ? { backgroundColor: draft.color } : undefined}>
                    <Icon className="size-5" />
                  </button>
                ))}
              </div>
            </fieldset>
          </div>
        )}
      </Modal>
    </>
  )
}

function Acoes({ c, onEdit, onArchive }: { c: Category; onEdit: () => void; onArchive: () => void }) {
  return (
    <div className="flex shrink-0">
      <button onClick={onEdit} className="flex size-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`Editar ${c.name}`}><Pencil className="size-4" /></button>
      <button onClick={onArchive} className="flex size-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={c.archived ? `Reativar ${c.name}` : `Arquivar ${c.name}`} title={c.archived ? 'Reativar' : 'Arquivar'}>
        {c.archived ? <ArchiveArrowUp className="size-4" /> : <Archive className="size-4" />}
      </button>
    </div>
  )
}
