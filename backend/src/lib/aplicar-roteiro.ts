// ============================================================
// Forja - Aplicar um roteiro padrão em artigos
// ============================================================
// Usado pela aplicação em um artigo (operacoes-artigo.ts) e pela aplicação
// em massa por tipo de peça (roteiros-padrao.ts). O modelo é resolvido contra
// o catálogo de Tipos de Serviço: cada tipo carrega a etapa, e é dela que a OP
// herda o destino no tótem.
// ============================================================

import { Prisma, type TipoServico } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import {
  PASSO_SEQUENCIA,
  ROTEIROS_PADRAO,
  type OperacaoRoteiroPadrao,
  type RoteiroPadrao,
} from '../data/roteiros-padrao.js';

/** Roteiro como vale hoje: o modelo do código ou, se o PCP salvou, a versão dele. */
export type RoteiroEfetivo = RoteiroPadrao & { ajustado: boolean; ajustadoEm: Date | null };

/** Ajustes salvos pelo PCP, por roteiro. Sem a tabela (migration ainda não rodou) vale o código. */
async function carregarAjustes() {
  try {
    const ajustes = await prisma.roteiroPadraoAjuste.findMany();
    return new Map(ajustes.map((a) => [a.roteiroId, a]));
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2021') return new Map();
    throw err;
  }
}

function aplicarAjuste(roteiro: RoteiroPadrao, ajuste?: { operacoes: Prisma.JsonValue; atualizadoEm: Date }): RoteiroEfetivo {
  if (!ajuste) return { ...roteiro, ajustado: false, ajustadoEm: null };
  return {
    ...roteiro,
    operacoes: ajuste.operacoes as unknown as OperacaoRoteiroPadrao[],
    ajustado: true,
    ajustadoEm: ajuste.atualizadoEm,
  };
}

export async function roteirosEfetivos(): Promise<RoteiroEfetivo[]> {
  const ajustes = await carregarAjustes();
  return ROTEIROS_PADRAO.map((r) => aplicarAjuste(r, ajustes.get(r.id)));
}

export async function buscarRoteiroEfetivo(id: string): Promise<RoteiroEfetivo | undefined> {
  return (await roteirosEfetivos()).find((r) => r.id === id);
}

export function codigosDoRoteiro(roteiro: RoteiroPadrao): number[] {
  return [
    ...new Set(
      roteiro.operacoes.flatMap((o) =>
        [o.codigoTipoServico, o.avisaEtapaDoCodigoTipoServico].filter((c): c is number => c != null),
      ),
    ),
  ];
}

/** Tipos de Serviço do roteiro, por código, e os códigos que não estão no catálogo. */
export async function resolverTipos(roteiro: RoteiroPadrao) {
  const codigos = codigosDoRoteiro(roteiro);
  const tipos = await prisma.tipoServico.findMany({ where: { codigo: { in: codigos }, ativo: true } });
  const porCodigo = new Map(tipos.map((t) => [t.codigo!, t]));
  return { porCodigo, faltando: codigos.filter((c) => !porCodigo.has(c)) };
}

/**
 * Etapa do roteiro como o PCP deixou antes de aplicar: uma operação do modelo
 * (pelo índice) ou um Tipo de Serviço do catálogo incluído à mão.
 */
export type EtapaEditada = { doRoteiro: number } | { codigoTipoServico: number };

/**
 * O modelo com as etapas na ordem e na seleção do PCP. Etapa incluída à mão
 * entra sem tempo nem instrução (o PCP completa depois, na operação) e herda
 * do catálogo se exige inspeção. Devolve null se algum índice não existe.
 */
export async function editarRoteiro<R extends RoteiroPadrao>(roteiro: R, etapas: EtapaEditada[]): Promise<R | null> {
  if (etapas.some((e) => 'doRoteiro' in e && !roteiro.operacoes[e.doRoteiro])) return null;
  const incluidos = etapas.flatMap((e) => ('codigoTipoServico' in e ? [e.codigoTipoServico] : []));
  const tipos = incluidos.length
    ? await prisma.tipoServico.findMany({ where: { codigo: { in: incluidos } }, select: { codigo: true, exigeInspecao: true } })
    : [];
  const inspecao = new Map(tipos.map((t) => [t.codigo!, t.exigeInspecao]));
  return {
    ...roteiro,
    operacoes: etapas.map((e) =>
      'doRoteiro' in e
        ? roteiro.operacoes[e.doRoteiro]
        : {
            codigoTipoServico: e.codigoTipoServico,
            observacoes: '',
            tempoUnitMin: 0,
            tempoSetupMin: 0,
            exigeInspecao: inspecao.get(e.codigoTipoServico) ?? false,
          },
    ),
  };
}

/** As operações do roteiro prontas para gravar num artigo (sequência 10, 20, 30…). */
export function operacoesDoRoteiro(
  artigoId: string,
  roteiro: RoteiroPadrao,
  porCodigo: Map<number, TipoServico>,
): Prisma.OperacaoArtigoCreateManyInput[] {
  return roteiro.operacoes.map((op, idx) => {
    const tipo = porCodigo.get(op.codigoTipoServico)!;
    return {
      artigoId,
      etapaId: tipo.etapaId,
      tipoServicoId: tipo.id,
      codigoOp: String((idx + 1) * PASSO_SEQUENCIA),
      ordem: idx,
      tipoServico: tipo.nome,
      tempoUnitMin: op.tempoUnitMin,
      tempoSetupMin: op.tempoSetupMin,
      exigeInspecao: op.exigeInspecao,
      gatilhoAlertaPecas: op.gatilhoAlertaPecas ?? null,
      avisaAoIniciar: op.avisaAoIniciar ?? false,
      terceirizada: op.terceirizada ?? false,
      fornecedor: op.fornecedor ?? null,
      prazoPrevistoDias: op.prazoPrevistoDias ?? null,
      esperaHoras: op.esperaHoras ?? null,
      exigeLoteCompleto: op.exigeLoteCompleto ?? false,
      etapaAvisadaId:
        op.avisaEtapaDoCodigoTipoServico != null
          ? (porCodigo.get(op.avisaEtapaDoCodigoTipoServico)?.etapaId ?? null)
          : null,
      observacoes: op.observacoes,
    };
  });
}

/** Artigos ativos (não arquivados) do filtro que ainda não têm nenhuma operação no roteiro. */
export function filtroSemRoteiro(f: { tipoProduto: string; clienteId?: string | null }): Prisma.ArtigoWhereInput {
  return {
    ativo: true,
    status: { not: 'arquivado' },
    tipoProduto: f.tipoProduto as Prisma.ArtigoWhereInput['tipoProduto'],
    ...(f.clienteId ? { clienteId: f.clienteId } : {}),
    operacoes: { none: {} },
  };
}
