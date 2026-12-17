'use client'

import React, { useMemo, useState } from 'react'
import { Package, Scissors, ChevronDown, ChevronUp } from 'lucide-react'

// ─── Tipos mínimos que o componente precisa ──────────────────────────────────
interface MovimentacaoResumo {
  id: number
  tipo: string
  valor: string | number
  motivo: string | null
  estornada: boolean
}

interface ItemCatalogo {
  nome: string
  preco?: number
  preco_venda?: number
  tipo: 'servico' | 'produto' | 'recebimento_ficha'
}

interface Props {
  movimentacoes: MovimentacaoResumo[]
  // Usado só para dividir o valor quando uma venda fiado/mista junta produto + serviço
  itensDisponiveis?: ItemCatalogo[]
}

type TipoItem = 'produto' | 'servico'

interface LinhaDetalhe {
  nome: string
  quantidade: number
  total: number
}

const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

// Lê "2x Heineken [PRODUTO]" / "1x Corte [SERVIÇO]" de dentro do motivo
const REGEX_ITEM = /(\d+)x\s+([^[\]]+?)\s*\[(PRODUTO|SERVI[ÇC]O)\]/gi

function extrairItens(motivo: string) {
  const itens: { quantidade: number; nome: string; tipo: TipoItem }[] = []
  let m: RegExpExecArray | null
  REGEX_ITEM.lastIndex = 0
  while ((m = REGEX_ITEM.exec(motivo)) !== null) {
    itens.push({
      quantidade: parseInt(m[1], 10) || 1,
      nome: m[2].trim(),
      tipo: m[3].toUpperCase() === 'PRODUTO' ? 'produto' : 'servico',
    })
  }
  return itens
}

// Valor total da venda. Na venda mista o lançamento só guarda a parte paga agora;
// o restante que foi pra ficha está escrito no motivo ("Restante R$ 10.00 na ficha").
function valorTotalDaVenda(mov: MovimentacaoResumo) {
  const valor = Number(mov.valor) || 0
  const motivo = mov.motivo ?? ''
  if (motivo.startsWith('[Venda Mista]')) {
    const restante = motivo.match(/Restante R\$ ([\d.]+) na ficha/)
    if (restante) return valor + (Number(restante[1]) || 0)
  }
  return valor
}

export function ResumoVendasTurno({ movimentacoes, itensDisponiveis = [] }: Props) {
  const [mostrar, setMostrar] = useState(false) // começa escondido
  const [aberto, setAberto] = useState<TipoItem | null>(null)

  const resumo = useMemo(() => {
    const precoCatalogo = new Map<string, number>()
    itensDisponiveis.forEach(i => {
      precoCatalogo.set(i.nome.trim().toUpperCase(), Number(i.preco_venda ?? i.preco ?? 0))
    })

    const acumulado: Record<TipoItem, Map<string, LinhaDetalhe>> = {
      produto: new Map(),
      servico: new Map(),
    }

    for (const mov of movimentacoes) {
      // Só vendas válidas: entradas não estornadas (sangria, estorno e acerto de ficha ficam de fora)
      if (mov.tipo !== 'entrada' || mov.estornada) continue
      const motivo = mov.motivo ?? ''
      if (motivo.startsWith('[Acerto via Caixa]')) continue

      const itens = extrairItens(motivo)
      if (itens.length === 0) continue

      const totalVenda = valorTotalDaVenda(mov)

      // Venda normal = 1 item por lançamento, valor exato.
      // Fiado/misto podem juntar vários itens num lançamento só: divide o valor
      // proporcionalmente ao preço de tabela de cada item (ou igualmente, se não achar o preço).
      const pesos = itens.map(i => (precoCatalogo.get(i.nome.toUpperCase()) ?? 0) * i.quantidade)
      const somaPesos = pesos.reduce((a, b) => a + b, 0)

      itens.forEach((item, idx) => {
        const valorItem = itens.length === 1
          ? totalVenda
          : somaPesos > 0
            ? totalVenda * (pesos[idx] / somaPesos)
            : totalVenda / itens.length

        const chave = item.nome.toUpperCase()
        const linha = acumulado[item.tipo].get(chave) ?? { nome: item.nome, quantidade: 0, total: 0 }
        linha.quantidade += item.quantidade
        linha.total += valorItem
        acumulado[item.tipo].set(chave, linha)
      })
    }

    const montar = (tipo: TipoItem) => {
      const detalhes = Array.from(acumulado[tipo].values()).sort((a, b) => b.total - a.total)
      return {
        detalhes,
        total: detalhes.reduce((a, d) => a + d.total, 0),
        quantidade: detalhes.reduce((a, d) => a + d.quantidade, 0),
      }
    }

    return { produto: montar('produto'), servico: montar('servico') }
  }, [movimentacoes, itensDisponiveis])

  const linhas: { tipo: TipoItem; titulo: string; Icone: typeof Package; cor: string }[] = [
    { tipo: 'servico', titulo: 'Serviços', Icone: Scissors, cor: 'text-sky-400' },
    { tipo: 'produto', titulo: 'Produtos', Icone: Package, cor: 'text-violet-400' },
  ]

  return (
    <div className="pt-4 border-t border-zinc-800/60 space-y-1.5">
      <button
        type="button"
        onClick={() => setMostrar(!mostrar)}
        className="w-full flex items-center justify-between text-[10px] font-bold tracking-widest uppercase text-zinc-500 hover:text-zinc-300 transition-colors mb-2"
      >
        <span>Total vendido no turno</span>
        <span>{mostrar ? '▲ Ocultar' : '▼ Ver'}</span>
      </button>

      {mostrar && <>
      {linhas.map(({ tipo, titulo, Icone, cor }) => {
        const dados = resumo[tipo]
        const estaAberto = aberto === tipo
        return (
          <div key={tipo} className="rounded-xl bg-zinc-800/40 overflow-hidden">
            <button
              type="button"
              onClick={() => setAberto(estaAberto ? null : tipo)}
              disabled={dados.detalhes.length === 0}
              className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-zinc-800/60 transition-colors disabled:cursor-default disabled:hover:bg-transparent"
            >
              <Icone size={14} className={cor} />
              <span className="text-xs font-bold tracking-widest uppercase text-zinc-300">{titulo}</span>
              <span className="text-[10px] text-zinc-600">
                {dados.quantidade} {dados.quantidade === 1 ? 'item' : 'itens'}
              </span>
              <span className="ml-auto text-sm font-bold tabular-nums text-green-400">{fmt(dados.total)}</span>
              {dados.detalhes.length > 0 && (
                estaAberto
                  ? <ChevronUp size={14} className="text-zinc-500" />
                  : <ChevronDown size={14} className="text-zinc-500" />
              )}
            </button>

            {estaAberto && (
              <div className="px-3 pb-2.5 space-y-1">
                {dados.detalhes.map(d => (
                  <div key={d.nome} className="flex items-center gap-2 text-xs pl-6">
                    <span className="text-zinc-500 tabular-nums w-8">{d.quantidade}x</span>
                    <span className="text-zinc-300 truncate uppercase">{d.nome}</span>
                    <span className="ml-auto text-zinc-300 tabular-nums">{fmt(d.total)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })}

      <div className="flex items-center justify-between px-3 pt-1 text-[10px] font-bold tracking-widest uppercase text-zinc-500">
        <span>Total geral</span>
        <span className="text-xs text-white tabular-nums">{fmt(resumo.produto.total + resumo.servico.total)}</span>
      </div>
      </>}
    </div>
  )
}
