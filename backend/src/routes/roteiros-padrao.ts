// ============================================================
// Forja - Rotas de Roteiro Padrão
// ============================================================
//   GET /api/roteiros-padrao — lista os modelos disponíveis,
//   já resolvidos contra o catálogo de Tipos de Serviço.
//   GET /api/roteiros-padrao/sem-roteiro — por tipo de peça, quantos
//   artigos ativos ainda estão sem roteiro.
//   POST /api/roteiros-padrao/:id/aplicar-em-massa — aplica o modelo em
//   todos os artigos sem roteiro de um tipo (e, se quiser, de um cliente).
//   Nunca substitui roteiro existente: a exceção o PCP ajusta no artigo.
//   PUT /api/roteiros-padrao/:id/etapas — grava o modelo como o PCP deixou
//   (etapas excluídas, incluídas do catálogo, reordenadas).
//   DELETE /api/roteiros-padrao/:id/ajuste — volta ao modelo original do código.
// ============================================================

import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Prisma, TipoProduto } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { PASSO_SEQUENCIA, buscarRoteiroPadrao } from '../data/roteiros-padrao.js';
import {
  buscarRoteiroEfetivo,
  editarRoteiro,
  filtroSemRoteiro,
  operacoesDoRoteiro,
  resolverTipos,
  roteirosEfetivos,
} from '../lib/aplicar-roteiro.js';
import { exigirModulo } from '../lib/acessos.js';

const emMassaSchema = z.object({
  tipoProduto: z.nativeEnum(TipoProduto),
  clienteId: z.string().uuid().optional().nullable(),
  /** true = só conta e mostra uma amostra, sem gravar */
  simular: z.boolean().default(false),
});

const salvarEtapasSchema = z.object({
  etapas: z
    .array(
      z.union([
        z.object({ doRoteiro: z.number().int().nonnegative() }),
        z.object({ codigoTipoServico: z.number().int() }),
      ]),
    )
    .min(1, 'O roteiro precisa de pelo menos uma etapa'),
});

/** Artigos gravados por transação: um tipo inteiro (~760) não vira uma transação gigante. */
const POR_VEZ = 100;

export async function roteirosPadraoRoutes(app: FastifyInstance) {
  app.get(
    '/roteiros-padrao',
    { onRequest: [app.authenticate] },
    async () => {
      const roteiros = await roteirosEfetivos();
      // Resolve os códigos contra o catálogo real, pra devolver o nome do
      // serviço e sinalizar se algum código não está cadastrado.
      const codigos = [
        ...new Set(
          roteiros.flatMap((r) =>
            r.operacoes.flatMap((o) =>
              [o.codigoTipoServico, o.avisaEtapaDoCodigoTipoServico].filter(
                (c): c is number => c != null,
              ),
            ),
          ),
        ),
      ];

      const tipos = await prisma.tipoServico.findMany({
        where: { codigo: { in: codigos }, ativo: true },
        include: { etapa: { select: { id: true, nome: true } } },
      });
      const porCodigo = new Map(tipos.map((t) => [t.codigo!, t]));

      const data = roteiros.map((roteiro) => {
        const operacoes = roteiro.operacoes.map((op, idx) => {
          const tipo = porCodigo.get(op.codigoTipoServico);
          return {
            codigoOp: String((idx + 1) * PASSO_SEQUENCIA),
            ordem: idx,
            codigoTipoServico: op.codigoTipoServico,
            tipoServico: tipo?.nome ?? null,
            etapa: tipo?.etapa.nome ?? null,
            observacoes: op.observacoes,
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
            avisaEtapa:
              op.avisaEtapaDoCodigoTipoServico != null
                ? (porCodigo.get(op.avisaEtapaDoCodigoTipoServico)?.etapa.nome ?? null)
                : null,
            /** true = o código não existe no catálogo de Tipos de Serviço */
            naoEncontrado: !tipo,
          };
        });

        return {
          id: roteiro.id,
          nome: roteiro.nome,
          descricao: roteiro.descricao,
          origem: roteiro.origem,
          revisaoPendente: roteiro.revisaoPendente,
          /** true = o PCP salvou uma versão editada; o modelo do código fica de reserva */
          ajustado: roteiro.ajustado,
          ajustadoEm: roteiro.ajustadoEm,
          totalOperacoes: operacoes.length,
          tempoTotalUnitMin: operacoes.reduce(
            (acc, o) => acc + o.tempoUnitMin + o.tempoSetupMin,
            0,
          ),
          /** true = algum código do roteiro não existe no catálogo */
          temPendencia: operacoes.some((o) => o.naoEncontrado),
          operacoes,
        };
      });

      return { data };
    },
  );

  app.get('/roteiros-padrao/sem-roteiro', { onRequest: [exigirModulo('artigos')] }, async () => {
    const [todos, sem] = await Promise.all([
      prisma.artigo.groupBy({ by: ['tipoProduto'], where: { ativo: true, status: { not: 'arquivado' } }, _count: { _all: true } }),
      prisma.artigo.groupBy({ by: ['tipoProduto'], where: { ativo: true, status: { not: 'arquivado' }, operacoes: { none: {} } }, _count: { _all: true } }),
    ]);
    const semPor = new Map(sem.map((g) => [g.tipoProduto, g._count._all]));
    const data = todos
      .map((g) => ({ tipoProduto: g.tipoProduto, total: g._count._all, semRoteiro: semPor.get(g.tipoProduto) ?? 0 }))
      .sort((a, b) => b.semRoteiro - a.semRoteiro);
    return { data };
  });

  app.post('/roteiros-padrao/:id/aplicar-em-massa', { onRequest: [exigirModulo('artigos')] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const roteiro = await buscarRoteiroEfetivo(id);
    if (!roteiro) return reply.code(404).send({ error: 'roteiro_nao_encontrado', message: 'Roteiro padrão não encontrado' });
    const parsed = emMassaSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'validation_error', message: 'Dados inválidos', issues: parsed.error.issues });
    const { porCodigo, faltando } = await resolverTipos(roteiro);
    if (faltando.length > 0) {
      return reply.code(409).send({
        error: 'tipos_servico_faltando',
        message: `Este roteiro usa Tipos de Serviço que não estão no catálogo (códigos: ${faltando.join(', ')}). Cadastre-os antes de aplicar.`,
        codigosFaltando: faltando,
      });
    }
    const where = filtroSemRoteiro(parsed.data);
    const alvos = await prisma.artigo.findMany({ where, select: { id: true, codigo: true, descricao: true }, orderBy: { codigo: 'asc' } });
    if (parsed.data.simular || alvos.length === 0) {
      return { data: { roteiro: roteiro.nome, simulado: true, total: alvos.length, amostra: alvos.slice(0, 8).map((a) => ({ codigo: a.codigo, descricao: a.descricao })) } };
    }
    let aplicados = 0;
    for (let i = 0; i < alvos.length; i += POR_VEZ) {
      const ids = alvos.slice(i, i + POR_VEZ).map((a) => a.id);
      aplicados += await prisma.$transaction(async (tx) => {
        // Confere de novo dentro da transação: alguém pode ter cadastrado o roteiro de um deles nesse meio-tempo.
        const livres = await tx.artigo.findMany({ where: { id: { in: ids }, operacoes: { none: {} } }, select: { id: true } });
        if (!livres.length) return 0;
        await tx.operacaoArtigo.createMany({ data: livres.flatMap((a) => operacoesDoRoteiro(a.id, roteiro, porCodigo)) });
        return livres.length;
      });
    }
    request.log.info({ roteiro: roteiro.id, tipoProduto: parsed.data.tipoProduto, clienteId: parsed.data.clienteId ?? null, aplicados, pessoaId: request.user?.pessoaId }, 'Roteiro padrão aplicado em massa');
    return reply.code(201).send({ data: { roteiro: roteiro.nome, simulado: false, total: alvos.length, aplicados, operacoesPorArtigo: roteiro.operacoes.length } });
  });

  app.put('/roteiros-padrao/:id/etapas', { onRequest: [exigirModulo('artigos')] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const atual = await buscarRoteiroEfetivo(id);
    if (!atual) return reply.code(404).send({ error: 'roteiro_nao_encontrado', message: 'Roteiro padrão não encontrado' });
    const parsed = salvarEtapasSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'validation_error', message: 'Dados inválidos', issues: parsed.error.issues });
    const editado = await editarRoteiro(atual, parsed.data.etapas);
    if (!editado) return reply.code(400).send({ error: 'validation_error', message: 'Etapa fora do roteiro. Reabra o modal e tente de novo.' });
    const { faltando } = await resolverTipos(editado);
    if (faltando.length > 0) {
      return reply.code(409).send({
        error: 'tipos_servico_faltando',
        message: `Tipos de Serviço fora do catálogo (códigos: ${faltando.join(', ')}). Cadastre-os antes de salvar.`,
        codigosFaltando: faltando,
      });
    }
    const operacoes = editado.operacoes as unknown as Prisma.InputJsonValue;
    const atualizadoPorId = request.user?.pessoaId ?? null;
    await prisma.roteiroPadraoAjuste.upsert({
      where: { roteiroId: id },
      create: { roteiroId: id, operacoes, atualizadoPorId },
      update: { operacoes, atualizadoPorId },
    });
    request.log.info({ roteiro: id, operacoes: editado.operacoes.length, pessoaId: atualizadoPorId }, 'Roteiro padrão ajustado');
    return { data: { roteiro: editado.nome, totalOperacoes: editado.operacoes.length } };
  });

  app.delete('/roteiros-padrao/:id/ajuste', { onRequest: [exigirModulo('artigos')] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!buscarRoteiroPadrao(id)) return reply.code(404).send({ error: 'roteiro_nao_encontrado', message: 'Roteiro padrão não encontrado' });
    await prisma.roteiroPadraoAjuste.deleteMany({ where: { roteiroId: id } });
    request.log.info({ roteiro: id, pessoaId: request.user?.pessoaId }, 'Roteiro padrão restaurado ao original');
    return reply.code(204).send();
  });
}
