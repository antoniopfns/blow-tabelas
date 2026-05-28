import { z } from "zod";

/**
 * Status que o MODELO pode emitir (conjunto amplo, para classificar honestamente
 * o que viu). "Vendido" agrupa tudo que não está disponível nem reservado
 * (vendido, permuta, indisponível, bloqueado...).
 */
export const StatusBrutoSchema = z.enum(["Disponível", "Reservado", "Vendido"]);
export type StatusBruto = z.infer<typeof StatusBrutoSchema>;

/** Status que sobrevivem ao filtro e saem no JSON canônico. */
export const StatusCanonicoSchema = z.enum(["Disponível", "Reservado"]);
export type StatusCanonico = z.infer<typeof StatusCanonicoSchema>;

/** Unidade como o modelo emite via tool. */
export const UnidadeBrutaSchema = z.object({
  descricao: z.string().min(1),
  bloco: z.number().nullable(),
  status: StatusBrutoSchema,
  valor: z.number(),
});
export type UnidadeBruta = z.infer<typeof UnidadeBrutaSchema>;

/** Unidade no formato canônico de saída: [{descricao, bloco, status, valor}]. */
export const UnidadeCanonicaSchema = z.object({
  descricao: z.string().min(1),
  bloco: z.number().nullable(),
  status: StatusCanonicoSchema,
  valor: z.number(),
});
export type UnidadeCanonica = z.infer<typeof UnidadeCanonicaSchema>;

/** Entrada da tool emit_unidades. */
export const ToolInputSchema = z.object({
  unidades: z.array(UnidadeBrutaSchema),
  inconsistencias: z.array(z.string()).optional(),
});
export type ToolInput = z.infer<typeof ToolInputSchema>;

/**
 * expected.json de referência. `bloco` é tolerante (default null) para o
 * preenchimento manual ficar simples.
 */
export const ExpectedUnidadesSchema = z.array(
  z.object({
    descricao: z.string().min(1),
    bloco: z.number().nullable().default(null),
    status: StatusCanonicoSchema,
    valor: z.number(),
  })
);
