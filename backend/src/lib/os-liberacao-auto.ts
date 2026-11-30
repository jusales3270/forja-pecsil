// ============================================================
// Forja - Liberação automática da OS que vem do orçamento ganho
// ============================================================
// Decisão do proprietário (30/11/2026): orçamento ganho no Business OS vai
// direto para a produção, sem o PCP clicar em "Liberar". O que a Forja não
// abre mão: o artigo precisa do roteiro (é dele que saem os lotes e as OPs).
//   - Artigo com roteiro: a OS sai "aberta" na hora, com o número do
//     orçamento/item (ORC-3434/1 → 3434/1), lotes, OPs, aviso à 1ª estação e
//     a lista de materiais.
//   - Artigo sem roteiro: a OS espera em rascunho e é liberada sozinha na
//     próxima conferência da integração depois que o roteiro for cadastrado.
// Treino nunca é liberado.
// ============================================================

import { prisma } from '../db/prisma.js';
import { ORIGEM_TREINO, PREFIXO_PROVISORIO, copiarMateriais, criarEvento, gerarLotesEOps, type AvisoChegada } from './os-producao.js';

/** Número da OS do orçamento: o código provisório sem o prefixo (ORC-3434/1 → 3434/1). */
export function numeroDaOsDoOrcamento(provisorio: string): string {
  const c = provisorio.trim();
  return c.toUpperCase().startsWith(PREFIXO_PROVISORIO) ? c.slice(PREFIXO_PROVISORIO.length) : c;
}

export type ResultadoLiberacao =
  | { liberada: true; codigoGrv: string; avisos: AvisoChegada[] }
  | { liberada: false; motivo: 'inexistente' | 'nao_e_rascunho' | 'treino' | 'artigo_nao_ativo' | 'artigo_sem_roteiro'; mensagem: string };

export async function liberarDoOrcamento(osId: string, autorId: string): Promise<ResultadoLiberacao> {
  const os = await prisma.oS.findUnique({ where: { id: osId } });
  if (!os) return { liberada: false, motivo: 'inexistente', mensagem: 'OS não encontrada.' };
  if (os.status !== 'rascunho') return { liberada: false, motivo: 'nao_e_rascunho', mensagem: `A OS já está "${os.status}".` };
  if (os.origem === ORIGEM_TREINO) return { liberada: false, motivo: 'treino', mensagem: 'Rascunho de treino não vai para produção.' };

  const artigo = await prisma.artigo.findUnique({ where: { id: os.artigoId }, include: { operacoes: { orderBy: { ordem: 'asc' } } } });
  if (!artigo || !artigo.ativo || artigo.status === 'arquivado') {
    return { liberada: false, motivo: 'artigo_nao_ativo', mensagem: `O artigo ${artigo?.codigo ?? ''} está inativo ou arquivado na Forja.`.replace('  ', ' ') };
  }
  if (!artigo.operacoes.length) {
    return { liberada: false, motivo: 'artigo_sem_roteiro', mensagem: `Falta o roteiro do artigo ${artigo.codigo} na Forja: cadastrado o roteiro, a OS vai sozinha para produção.` };
  }

  // Número da OS: orçamento/item. Se já existir (orçamento refaturado), ganha um sufixo.
  const base = numeroDaOsDoOrcamento(os.codigoGrv);
  let codigoGrv = base;
  for (let n = 2; await prisma.oS.findFirst({ where: { codigoGrv, NOT: { id: os.id } }, select: { id: true } }); n++) codigoGrv = `${base}-${n}`;

  const divisaoLotes = [os.quantidadeTotal];
  const avisos: AvisoChegada[] = [];
  try {
    await prisma.$transaction(async (tx) => {
      // Artigo novo do orçamento nasce em rascunho: com roteiro, vira ativo aqui.
      if (artigo.status === 'rascunho') await tx.artigo.update({ where: { id: artigo.id }, data: { status: 'ativo' } });
      const virou = await tx.oS.updateMany({
        where: { id: os.id, status: 'rascunho' },
        data: { codigoGrv, status: 'aberta', liberadaEm: new Date(), dataAbertura: new Date() },
      });
      if (virou.count !== 1) throw Object.assign(new Error('já liberada'), { code: 'JA_LIBERADA' });
      await criarEvento(tx, {
        osId: os.id,
        tipo: 'os_liberada',
        autorId,
        payload: { codigoGrv, codigoProvisorio: os.codigoGrv, artigoId: artigo.id, quantidadeTotal: os.quantidadeTotal, quantidadeLotes: 1, divisaoLotes, automatica: true },
      });
      avisos.push(...(await gerarLotesEOps(tx, { osId: os.id, operacoes: artigo.operacoes, divisaoLotes, autorId })));
      await copiarMateriais(tx, { osId: os.id, artigoId: artigo.id, quantidadeTotal: os.quantidadeTotal });
    });
  } catch (err: any) {
    if (err?.code === 'JA_LIBERADA') return { liberada: false, motivo: 'nao_e_rascunho', mensagem: 'A OS acabou de ser liberada.' };
    throw err;
  }
  return { liberada: true, codigoGrv, avisos };
}
