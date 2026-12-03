// ============================================================
// Forja - Hooks de API para Roteiros Padrão
// ============================================================

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

export interface OperacaoRoteiroPadrao {
  codigoOp: string;
  ordem: number;
  codigoTipoServico: number;
  tipoServico: string | null;
  etapa: string | null;
  observacoes: string;
  tempoUnitMin: number;
  tempoSetupMin: number;
  exigeInspecao: boolean;
  naoEncontrado: boolean;
}

export interface RoteiroPadrao {
  id: string;
  nome: string;
  descricao: string;
  origem: string;
  revisaoPendente: boolean;
  /** true = o PCP salvou uma versão editada deste modelo */
  ajustado: boolean;
  ajustadoEm: string | null;
  totalOperacoes: number;
  tempoTotalUnitMin: number;
  temPendencia: boolean;
  operacoes: OperacaoRoteiroPadrao[];
}

/** Etapa como o PCP deixou: operação do modelo (índice) ou Tipo de Serviço incluído à mão. */
export type EtapaAplicar = { doRoteiro: number } | { codigoTipoServico: number };

export interface AplicarRoteiroInput {
  roteiroId: string;
  substituir?: boolean;
  /** Ausente = aplica o modelo inteiro, sem edição. */
  etapas?: EtapaAplicar[];
}

const QUERY_KEY = ['roteiros-padrao'] as const;

export function useRoteirosPadrao() {
  return useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const { data } = await api.get<{ data: RoteiroPadrao[] }>('/roteiros-padrao');
      return data.data;
    },
  });
}

export function useAplicarRoteiro(artigoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: AplicarRoteiroInput) => {
      const { data } = await api.post(
        `/artigos/${artigoId}/operacoes/aplicar-roteiro`,
        input,
      );
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['operacoes', artigoId] });
      qc.invalidateQueries({ queryKey: ['artigos', 'detail', artigoId] });
    },
  });
}

/** Grava o modelo como o PCP deixou no modal; vale pros próximos artigos. */
export function useSalvarRoteiro() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ roteiroId, etapas }: { roteiroId: string; etapas: EtapaAplicar[] }) => {
      await api.put(`/roteiros-padrao/${roteiroId}/etapas`, { etapas });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: QUERY_KEY }),
  });
}

/** Descarta a versão salva e volta ao modelo original. */
export function useRestaurarRoteiro() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (roteiroId: string) => {
      await api.delete(`/roteiros-padrao/${roteiroId}/ajuste`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: QUERY_KEY }),
  });
}

export interface SemRoteiroPorTipo {
  tipoProduto: string;
  total: number;
  semRoteiro: number;
}

export function useArtigosSemRoteiro(ativo = true) {
  return useQuery({
    queryKey: ['roteiros-padrao', 'sem-roteiro'],
    queryFn: async () => {
      const { data } = await api.get<{ data: SemRoteiroPorTipo[] }>('/roteiros-padrao/sem-roteiro');
      return data.data;
    },
    enabled: ativo,
  });
}

export interface AplicarEmMassaInput {
  roteiroId: string;
  tipoProduto: string;
  clienteId?: string | null;
  simular: boolean;
}

export interface AplicarEmMassaResultado {
  roteiro: string;
  simulado: boolean;
  total: number;
  aplicados?: number;
  operacoesPorArtigo?: number;
  amostra?: { codigo: string; descricao: string }[];
}

/** Aplica o modelo em todos os artigos sem roteiro do tipo (simular = só conta). */
export function useAplicarEmMassa() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ roteiroId, ...corpo }: AplicarEmMassaInput) => {
      const { data } = await api.post<{ data: AplicarEmMassaResultado }>(`/roteiros-padrao/${roteiroId}/aplicar-em-massa`, corpo);
      return data.data;
    },
    onSuccess: (r) => {
      if (r.simulado) return;
      qc.invalidateQueries({ queryKey: ['roteiros-padrao', 'sem-roteiro'] });
      qc.invalidateQueries({ queryKey: ['artigos'] });
      qc.invalidateQueries({ queryKey: ['operacoes'] });
    },
  });
}

/** 212 -> "3h32" / 45 -> "45min" / 4.5 -> "4min30s" */
export function formatarMinutos(min: number): string {
  const totalSegundos = Math.round(min * 60);
  const h = Math.floor(totalSegundos / 3600);
  const m = Math.floor((totalSegundos % 3600) / 60);
  const s = totalSegundos % 60;
  if (s > 0) {
    return h > 0 ? `${h}h${m}min${s}s` : `${m}min${s}s`;
  }
  if (h === 0) return `${m}min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}
