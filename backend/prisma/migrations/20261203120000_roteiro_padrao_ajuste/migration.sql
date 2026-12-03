-- Roteiro padrão editado pelo PCP (etapas incluídas, excluídas, reordenadas).
-- O modelo original continua no código; o ajuste substitui as operações dele.

-- CreateTable
CREATE TABLE "roteiros_padrao_ajustes" (
    "roteiro_id" TEXT NOT NULL,
    "operacoes" JSONB NOT NULL,
    "atualizado_por_id" TEXT,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "roteiros_padrao_ajustes_pkey" PRIMARY KEY ("roteiro_id")
);
