// ============================================================
// Forja - Modal: aplicar roteiro padrão no Artigo
// Escolha manual do modelo; clicar no modelo abre as etapas pra editar
// (tirar, incluir do catálogo de Tipos de Serviço, reordenar) antes de aplicar
// ============================================================

import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '../../../components/Modal';
import { useTheme } from '../../../lib/theme-store';
import {
  useRoteirosPadrao,
  useAplicarRoteiro,
  useSalvarRoteiro,
  useRestaurarRoteiro,
  formatarMinutos,
  type EtapaAplicar,
  type RoteiroPadrao,
} from '../../../hooks/useRoteirosPadrao';
import { useTiposServicoList, type TipoServico } from '../../../hooks/useTiposServico';

/** Uma linha do roteiro em edição. doRoteiro = índice no modelo; null = incluída do catálogo. */
interface EtapaLinha {
  chave: string;
  doRoteiro: number | null;
  codigoTipoServico: number;
  tipoServico: string | null;
  etapa: string | null;
  observacoes: string;
  tempoUnitMin: number;
  tempoSetupMin: number;
  exigeInspecao: boolean;
  naoEncontrado: boolean;
}

function linhasDoRoteiro(r: RoteiroPadrao): EtapaLinha[] {
  return r.operacoes.map((op, i) => ({
    chave: `r${i}`,
    doRoteiro: i,
    codigoTipoServico: op.codigoTipoServico,
    tipoServico: op.tipoServico,
    etapa: op.etapa,
    observacoes: op.observacoes,
    tempoUnitMin: op.tempoUnitMin,
    tempoSetupMin: op.tempoSetupMin,
    exigeInspecao: op.exigeInspecao,
    naoEncontrado: op.naoEncontrado,
  }));
}

interface Props {
  artigoId: string;
  totalOperacoesExistentes: number;
  onClose: () => void;
}

/** Classes por tema — o modo escuro é o original, o claro foi calibrado pra leitura no chão de fábrica. */
function classesTema(claro: boolean) {
  return claro
    ? {
        texto: 'text-slate-600',
        titulo: 'text-slate-900',
        sub: 'text-slate-500',
        cardBorda: 'border-slate-200 hover:border-slate-400 bg-white',
        cardBordaSel: 'border-forja-500 bg-forja-50',
        cardTitulo: 'text-slate-900',
        cardSub: 'text-slate-600',
        cardNumero: 'text-forja-600',
        cardTempo: 'text-slate-500',
        tabelaBorda: 'border border-slate-200 bg-white',
        thead: 'bg-slate-100 text-slate-600',
        divisor: 'divide-slate-200',
        linhaHover: 'hover:bg-slate-50',
        seq: 'text-slate-500',
        cod: 'text-forja-600',
        servico: 'text-slate-800',
        etapa: 'text-slate-500',
        oQueFazer: 'text-slate-900',
        tempo: 'text-slate-700',
        setup: 'text-slate-500',
        aviso: 'bg-red-50 border-red-300 text-red-900',
        avisoSalvar: 'bg-amber-50 border-amber-300 text-amber-900',
        avisoOk: 'bg-emerald-50 border-emerald-300 text-emerald-900',
        badgeConferir: 'bg-amber-100 text-amber-800 border-amber-400',
        badgeFalta: 'bg-red-100 text-red-800 border-red-400',
        badgeInsp: 'bg-purple-100 text-purple-800 border-purple-300',
        badgeNova: 'bg-emerald-100 text-emerald-800 border-emerald-300',
        botaoIcone: 'text-slate-500 hover:text-slate-900 hover:bg-slate-100',
        botaoRemover: 'text-slate-400 hover:text-red-600 hover:bg-red-50',
        botaoIncluir: 'border-slate-300 text-slate-700 hover:border-forja-500 hover:text-forja-600',
        painel: 'border-slate-300 bg-white shadow-lg',
        busca: 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400',
        grupo: 'bg-slate-100 text-slate-500',
        opcao: 'hover:bg-slate-50 text-slate-800',
        rodape: 'border-slate-200',
      }
    : {
        texto: 'text-neutral-400',
        titulo: 'text-neutral-200',
        sub: 'text-neutral-500',
        cardBorda: 'border-neutral-800 hover:border-neutral-700 bg-neutral-900/50',
        cardBordaSel: 'border-forja-500 bg-forja-500/10',
        cardTitulo: 'text-neutral-100',
        cardSub: 'text-neutral-400',
        cardNumero: 'text-forja-400',
        cardTempo: 'text-neutral-500',
        tabelaBorda: 'subcard',
        thead: 'bg-neutral-950 text-neutral-400',
        divisor: 'divide-neutral-800',
        linhaHover: 'hover:bg-neutral-800/30',
        seq: 'text-neutral-500',
        cod: 'text-forja-400',
        servico: 'text-neutral-300',
        etapa: 'text-neutral-500',
        oQueFazer: 'text-neutral-200',
        tempo: 'text-neutral-300',
        setup: 'text-neutral-500',
        aviso: 'bg-red-500/10 border-red-500/30 text-red-200',
        avisoSalvar: 'bg-amber-500/10 border-amber-500/30 text-amber-200',
        avisoOk: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200',
        badgeConferir: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
        badgeFalta: 'bg-red-500/15 text-red-400 border-red-500/30',
        badgeInsp: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
        badgeNova: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        botaoIcone: 'text-neutral-500 hover:text-neutral-100 hover:bg-neutral-800',
        botaoRemover: 'text-neutral-500 hover:text-red-400 hover:bg-red-500/10',
        botaoIncluir: 'border-neutral-700 text-neutral-300 hover:border-forja-500 hover:text-forja-400',
        painel: 'border-neutral-700 bg-neutral-900 shadow-xl',
        busca: 'bg-neutral-950 border-neutral-700 text-neutral-100 placeholder:text-neutral-600',
        grupo: 'bg-neutral-950 text-neutral-500',
        opcao: 'hover:bg-neutral-800/60 text-neutral-200',
        rodape: 'border-neutral-800',
      };
}

export function AplicarRoteiroModal({
  artigoId,
  totalOperacoesExistentes,
  onClose,
}: Props) {
  const { claro } = useTheme();
  const T = classesTema(claro);

  const { data: roteiros, isLoading, refetch } = useRoteirosPadrao();
  const aplicar = useAplicarRoteiro(artigoId);
  const salvar = useSalvarRoteiro();
  const restaurar = useRestaurarRoteiro();
  const ocupado = aplicar.isPending || salvar.isPending || restaurar.isPending;

  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [precisaConfirmar, setPrecisaConfirmar] = useState(false);

  const [etapas, setEtapas] = useState<EtapaLinha[]>([]);
  const [salvoMsg, setSalvoMsg] = useState<string | null>(null);
  const [confirmarRestaurar, setConfirmarRestaurar] = useState(false);
  const proximaChave = useRef(0);
  const editorRef = useRef<HTMLDivElement>(null);

  const selecionado = roteiros?.find((r) => r.id === selecionadoId) ?? null;

  // Clicou no modelo: as etapas dele viram editáveis e a tela desce até elas.
  useEffect(() => {
    if (!selecionadoId) return;
    editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [selecionadoId]);

  const editado =
    !!selecionado &&
    (etapas.length !== selecionado.operacoes.length || etapas.some((e, i) => e.doRoteiro !== i));
  const tempoTotal = etapas.reduce((acc, e) => acc + e.tempoUnitMin + e.tempoSetupMin, 0);

  function mudarEtapas(novas: EtapaLinha[]) {
    setEtapas(novas);
    setPrecisaConfirmar(false);
    setErro(null);
    setSalvoMsg(null);
    setConfirmarRestaurar(false);
  }

  const etapasParaEnviar = (): EtapaAplicar[] =>
    etapas.map((e) =>
      e.doRoteiro != null ? { doRoteiro: e.doRoteiro } : { codigoTipoServico: e.codigoTipoServico },
    );

  /** Depois de gravar ou restaurar, a tela passa a mostrar o roteiro como ficou no servidor. */
  async function recarregar(roteiroId: string, msg: string) {
    const { data } = await refetch();
    const atualizado = data?.find((r) => r.id === roteiroId);
    if (atualizado) mudarEtapas(linhasDoRoteiro(atualizado));
    setSalvoMsg(msg);
  }

  async function handleSalvar() {
    if (!selecionado || etapas.length === 0) return;
    setErro(null);
    try {
      await salvar.mutateAsync({ roteiroId: selecionado.id, etapas: etapasParaEnviar() });
      await recarregar(selecionado.id, 'Roteiro salvo. Vale para os próximos artigos em que ele for aplicado.');
    } catch (e: any) {
      setErro(e?.response?.data?.message ?? 'Erro ao salvar o roteiro. Tente novamente.');
    }
  }

  async function handleRestaurar() {
    if (!selecionado) return;
    if (!confirmarRestaurar) {
      setConfirmarRestaurar(true);
      return;
    }
    setErro(null);
    try {
      await restaurar.mutateAsync(selecionado.id);
      await recarregar(selecionado.id, 'Roteiro voltou ao modelo original.');
    } catch (e: any) {
      setErro(e?.response?.data?.message ?? 'Erro ao restaurar o roteiro. Tente novamente.');
    }
  }

  function mover(idx: number, delta: number) {
    const alvo = idx + delta;
    if (alvo < 0 || alvo >= etapas.length) return;
    const novas = [...etapas];
    [novas[idx], novas[alvo]] = [novas[alvo], novas[idx]];
    mudarEtapas(novas);
  }

  function incluir(tipos: TipoServico[]) {
    mudarEtapas([
      ...etapas,
      ...tipos.map((t) => ({
        chave: `n${proximaChave.current++}`,
        doRoteiro: null,
        codigoTipoServico: t.codigo!,
        tipoServico: t.nome,
        etapa: t.etapa?.nome ?? null,
        observacoes: '',
        tempoUnitMin: 0,
        tempoSetupMin: 0,
        exigeInspecao: t.exigeInspecao,
        naoEncontrado: false,
      })),
    ]);
  }

  async function handleAplicar(substituir = false) {
    if (!selecionado || etapas.length === 0) return;
    setErro(null);
    try {
      await aplicar.mutateAsync({
        roteiroId: selecionado.id,
        substituir,
        etapas: editado ? etapasParaEnviar() : undefined,
      });
      onClose();
    } catch (e: any) {
      const codigo = e?.response?.data?.error;
      if (codigo === 'artigo_ja_tem_operacoes') {
        setPrecisaConfirmar(true);
        return;
      }
      setErro(
        e?.response?.data?.message ?? 'Erro ao aplicar o roteiro. Tente novamente.',
      );
    }
  }

  return (
    <Modal
      open
      onClose={ocupado ? () => {} : onClose}
      title="Aplicar roteiro padrão"
      size="lg"
      footer={
        <>
          <button
            onClick={onClose}
            disabled={ocupado}
            className="btn-ghost px-4 py-2 text-sm"
          >
            Cancelar
          </button>
          <button
            onClick={() => handleAplicar(precisaConfirmar)}
            disabled={!selecionado || etapas.length === 0 || ocupado}
            className={`px-5 py-2 text-sm font-medium rounded-lg transition disabled:opacity-40 ${
              precisaConfirmar
                ? 'bg-red-600 hover:bg-red-700 text-white'
                : 'btn-primary'
            }`}
          >
            {aplicar.isPending
              ? 'Aplicando...'
              : precisaConfirmar
                ? `Substituir ${totalOperacoesExistentes} e aplicar ${etapas.length}`
                : !selecionado
                  ? 'Selecione um roteiro'
                  : etapas.length === 0
                    ? 'Inclua ao menos uma etapa'
                    : `Aplicar ${etapas.length} operações`}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className={`text-sm ${T.texto}`}>
          Escolha um modelo de processo. Ao clicar nele, as etapas abrem logo
          abaixo: dá pra tirar, incluir outras e mudar a ordem. Use “Salvar
          alterações no roteiro” para que o modelo fique assim nos próximos artigos.
          Tempos e instruções podem ser ajustados depois, operação a operação.
        </p>

        {precisaConfirmar && (
          <div className={`px-3 py-2 rounded-lg border text-sm ${T.aviso}`}>
            Este artigo já tem <strong>{totalOperacoesExistentes} operação(ões)</strong>.
            Aplicar o roteiro vai <strong>apagar todas</strong> e recriar a partir do
            modelo. Clique de novo no botão vermelho para confirmar.
          </div>
        )}

        {erro && <div className="error-message">{erro}</div>}

        {isLoading && (
          <div className={`text-center py-6 ${T.sub}`}>Carregando roteiros...</div>
        )}

        {/* Lista de roteiros */}
        {roteiros && (
          <div className="space-y-2">
            {roteiros.map((r) => (
              <CardRoteiro
                key={r.id}
                roteiro={r}
                T={T}
                selecionado={r.id === selecionadoId}
                onSelecionar={() => {
                  if (r.id === selecionadoId) {
                    editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    return;
                  }
                  setSelecionadoId(r.id);
                  mudarEtapas(linhasDoRoteiro(r));
                }}
              />
            ))}
          </div>
        )}

        {/* Etapas do roteiro selecionado, editáveis */}
        {selecionado && (
          <div ref={editorRef} className="scroll-mt-2">
            <div className="flex items-center justify-between mb-2 gap-2">
              <h4 className={`text-sm font-semibold ${T.titulo}`}>
                Etapas do processo
                {editado && (
                  <button
                    type="button"
                    onClick={() => mudarEtapas(linhasDoRoteiro(selecionado))}
                    className={`ml-3 text-xs font-normal underline ${T.sub}`}
                  >
                    desfazer alterações
                  </button>
                )}
              </h4>
              <span className={`text-xs ${T.sub}`}>
                {etapas.length} operações · {formatarMinutos(tempoTotal)} por peça
              </span>
            </div>

            <div className={`rounded-lg overflow-hidden max-h-80 overflow-y-auto ${T.tabelaBorda}`}>
              <table className="w-full text-xs">
                <thead
                  className={`uppercase tracking-wide sticky top-0 z-10 ${T.thead}`}
                >
                  <tr>
                    <th className="text-left px-3 py-2 w-12">Seq</th>
                    <th className="text-left px-3 py-2 w-12">Cód</th>
                    <th className="text-left px-3 py-2">Serviço</th>
                    <th className="text-left px-3 py-2">O que fazer</th>
                    <th className="text-right px-3 py-2 w-16">Tempo</th>
                    <th className="px-2 py-2 w-20"><span className="sr-only">Ações</span></th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${T.divisor}`}>
                  {etapas.length === 0 && (
                    <tr>
                      <td colSpan={6} className={`px-3 py-6 text-center ${T.sub}`}>
                        Nenhuma etapa. Inclua pelo menos uma abaixo.
                      </td>
                    </tr>
                  )}
                  {etapas.map((op, idx) => (
                    <tr key={op.chave} className={T.linhaHover}>
                      <td className={`px-3 py-2 font-mono ${T.seq}`}>
                        {(idx + 1) * 10}
                      </td>
                      <td className={`px-3 py-2 font-mono font-semibold ${T.cod}`}>
                        {op.codigoTipoServico}
                      </td>
                      <td className={`px-3 py-2 ${T.servico}`}>
                        {op.naoEncontrado ? (
                          <span className="text-red-500 font-medium">
                            ⚠ código não cadastrado
                          </span>
                        ) : (
                          <>
                            <div>{op.tipoServico}</div>
                            <div className={`text-[10px] ${T.etapa}`}>{op.etapa}</div>
                          </>
                        )}
                      </td>
                      <td className={`px-3 py-2 whitespace-pre-line ${T.oQueFazer}`}>
                        {op.doRoteiro == null ? (
                          <span className={`italic ${T.sub}`}>
                            preencher depois na operação
                          </span>
                        ) : (
                          op.observacoes
                        )}
                        {op.doRoteiro == null && (
                          <span
                            className={`ml-2 inline-block px-1.5 py-0.5 text-[9px] uppercase border rounded ${T.badgeNova}`}
                          >
                            incluída
                          </span>
                        )}
                        {op.exigeInspecao && (
                          <span
                            className={`ml-2 inline-block px-1.5 py-0.5 text-[9px] uppercase border rounded ${T.badgeInsp}`}
                          >
                            inspeção
                          </span>
                        )}
                      </td>
                      <td className={`px-3 py-2 text-right font-mono ${T.tempo}`}>
                        {op.doRoteiro == null ? '—' : formatarMinutos(op.tempoUnitMin)}
                        {op.tempoSetupMin > 0 && (
                          <div className={`text-[10px] ${T.setup}`}>
                            +{op.tempoSetupMin}min setup
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center justify-end gap-0.5">
                          <button
                            type="button"
                            onClick={() => mover(idx, -1)}
                            disabled={idx === 0}
                            title="Subir"
                            aria-label="Subir etapa"
                            className={`w-6 h-6 rounded disabled:opacity-20 ${T.botaoIcone}`}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            onClick={() => mover(idx, 1)}
                            disabled={idx === etapas.length - 1}
                            title="Descer"
                            aria-label="Descer etapa"
                            className={`w-6 h-6 rounded disabled:opacity-20 ${T.botaoIcone}`}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            onClick={() => mudarEtapas(etapas.filter((_, i) => i !== idx))}
                            title="Excluir etapa"
                            aria-label="Excluir etapa"
                            className={`w-6 h-6 rounded ${T.botaoRemover}`}
                          >
                            ✕
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <SeletorEtapas T={T} onIncluir={incluir} />

            {editado && (
              <div className={`mt-3 px-3 py-2 rounded-lg border text-sm flex flex-wrap items-center justify-between gap-2 ${T.avisoSalvar}`}>
                <span>Alterações ainda não gravadas no roteiro.</span>
                <button
                  type="button"
                  onClick={handleSalvar}
                  disabled={etapas.length === 0 || ocupado}
                  className="btn-primary px-4 py-1.5 text-sm rounded-lg disabled:opacity-40"
                >
                  {salvar.isPending ? 'Salvando...' : 'Salvar alterações no roteiro'}
                </button>
              </div>
            )}

            {salvoMsg && !editado && (
              <div className={`mt-3 px-3 py-2 rounded-lg border text-sm ${T.avisoOk}`}>{salvoMsg}</div>
            )}

            {selecionado.ajustado && !editado && (
              <div className={`mt-2 text-xs flex flex-wrap items-center gap-2 ${T.sub}`}>
                <span>
                  Versão editada pelo PCP
                  {selecionado.ajustadoEm &&
                    ` em ${new Date(selecionado.ajustadoEm).toLocaleDateString('pt-BR')}`}
                  .
                </span>
                <button
                  type="button"
                  onClick={handleRestaurar}
                  disabled={ocupado}
                  className={`underline ${confirmarRestaurar ? 'text-red-500 font-medium' : ''}`}
                >
                  {restaurar.isPending
                    ? 'Restaurando...'
                    : confirmarRestaurar
                      ? 'Clique de novo para voltar ao modelo original'
                      : 'restaurar original'}
                </button>
              </div>
            )}

            <p className={`text-[11px] mt-2 ${T.sub}`}>Origem: {selecionado.origem}</p>
          </div>
        )}
      </div>
    </Modal>
  );
}

// ============================================================

function CardRoteiro({
  roteiro,
  selecionado,
  onSelecionar,
  T,
}: {
  roteiro: RoteiroPadrao;
  selecionado: boolean;
  onSelecionar: () => void;
  T: ReturnType<typeof classesTema>;
}) {
  return (
    <button
      onClick={onSelecionar}
      className={`w-full text-left p-3 rounded-lg border transition ${
        selecionado ? T.cardBordaSel : T.cardBorda
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={`font-medium ${T.cardTitulo}`}>{roteiro.nome}</span>
            {roteiro.ajustado && (
              <span
                className={`px-1.5 py-0.5 text-[9px] uppercase border rounded ${T.badgeNova}`}
                title="Etapas ajustadas e salvas pelo PCP"
              >
                editado
              </span>
            )}
            {roteiro.revisaoPendente && (
              <span
                className={`px-1.5 py-0.5 text-[9px] uppercase border rounded ${T.badgeConferir}`}
                title="Observações extraídas de fonte parcialmente legível — conferir com o PCP"
              >
                conferir
              </span>
            )}
            {roteiro.temPendencia && (
              <span
                className={`px-1.5 py-0.5 text-[9px] uppercase border rounded ${T.badgeFalta}`}
              >
                falta cadastro
              </span>
            )}
          </div>
          <div className={`text-xs mt-0.5 ${T.cardSub}`}>{roteiro.descricao}</div>
        </div>
        <div className="text-right shrink-0">
          <div className={`text-sm font-mono font-semibold ${T.cardNumero}`}>
            {roteiro.totalOperacoes} ops
          </div>
          <div className={`text-[10px] ${T.cardTempo}`}>
            {formatarMinutos(roteiro.tempoTotalUnitMin)}/peça
          </div>
        </div>
      </div>
    </button>
  );
}

// ============================================================

/** Dropdown rolável com o catálogo de Tipos de Serviço; marca um ou vários e inclui no fim. */
function SeletorEtapas({
  T,
  onIncluir,
}: {
  T: ReturnType<typeof classesTema>;
  onIncluir: (tipos: TipoServico[]) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const { data: tipos, isLoading } = useTiposServicoList({ ativo: true });

  // Só entra quem tem código: o roteiro resolve as etapas pelo código do catálogo.
  const grupos = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const filtrados = (tipos ?? []).filter(
      (t) =>
        t.codigo != null &&
        (!termo ||
          t.nome.toLowerCase().includes(termo) ||
          String(t.codigo).includes(termo) ||
          (t.etapa?.nome ?? '').toLowerCase().includes(termo)),
    );
    const porEtapa = new Map<string, TipoServico[]>();
    for (const t of filtrados) {
      const nome = t.etapa?.nome ?? 'Sem estação';
      porEtapa.set(nome, [...(porEtapa.get(nome) ?? []), t]);
    }
    return [...porEtapa.entries()];
  }, [tipos, busca]);

  function alternar(id: string) {
    const novo = new Set(marcados);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    setMarcados(novo);
  }

  function fechar() {
    setAberto(false);
    setBusca('');
    setMarcados(new Set());
  }

  function confirmar() {
    // Mantém a ordem do catálogo, que segue a sequência produtiva.
    onIncluir((tipos ?? []).filter((t) => marcados.has(t.id)));
    fechar();
  }

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        className={`mt-2 w-full py-2 text-sm rounded-lg border border-dashed transition ${T.botaoIncluir}`}
      >
        + Incluir etapas
      </button>
    );
  }

  return (
    <div className={`mt-2 rounded-lg border ${T.painel}`}>
      <div className="p-2">
        <input
          autoFocus
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por serviço, código ou estação..."
          className={`w-full px-3 py-2 text-sm rounded-md border outline-none focus:border-forja-500 ${T.busca}`}
        />
      </div>

      <div className="max-h-64 overflow-y-auto">
        {isLoading && <div className={`px-3 py-4 text-center text-sm ${T.sub}`}>Carregando...</div>}
        {!isLoading && grupos.length === 0 && (
          <div className={`px-3 py-4 text-center text-sm ${T.sub}`}>Nenhum serviço encontrado.</div>
        )}
        {grupos.map(([etapa, lista]) => (
          <div key={etapa}>
            <div className={`px-3 py-1 text-[10px] uppercase tracking-wide sticky top-0 ${T.grupo}`}>
              {etapa}
            </div>
            {lista.map((t) => (
              <label
                key={t.id}
                className={`flex items-center gap-3 px-3 py-2 text-sm cursor-pointer ${T.opcao}`}
              >
                <input
                  type="checkbox"
                  checked={marcados.has(t.id)}
                  onChange={() => alternar(t.id)}
                  className="accent-forja-500"
                />
                <span className={`font-mono text-xs w-8 ${T.cod}`}>{t.codigo}</span>
                <span className="flex-1">{t.nome}</span>
              </label>
            ))}
          </div>
        ))}
      </div>

      <div className={`flex items-center justify-end gap-2 p-2 border-t ${T.rodape}`}>
        <button type="button" onClick={fechar} className="btn-ghost px-3 py-1.5 text-sm">
          Fechar
        </button>
        <button
          type="button"
          onClick={confirmar}
          disabled={marcados.size === 0}
          className="btn-primary px-4 py-1.5 text-sm rounded-lg disabled:opacity-40"
        >
          Incluir {marcados.size > 0 ? `${marcados.size} etapa${marcados.size > 1 ? 's' : ''}` : 'etapas'}
        </button>
      </div>
    </div>
  );
}
