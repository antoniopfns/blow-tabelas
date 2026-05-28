import { z } from "zod";

export const StatusUnidadeSchema = z.enum([
  "Disponível",
  "Reservado",
  "Vendido",
  "REVISAR_MANUALMENTE",
]);

export type StatusUnidade = z.infer<typeof StatusUnidadeSchema>;

export const UnidadeOrbitSchema = z.object({
  descricao: z.string().min(1),
  status: StatusUnidadeSchema,
  valor: z.number(),
});

export type UnidadeOrbit = z.infer<typeof UnidadeOrbitSchema>;

export const OrbitResultSchema = z.object({
  mode: z.enum(["no-tools", "tools"]),
  unidades: z.array(UnidadeOrbitSchema),
  raw: z.unknown().optional(),
  usage: z.unknown().optional(),
});

export type OrbitResult = z.infer<typeof OrbitResultSchema>;

export const LogExecucaoSchema = z.object({
  total_unidades: z.number(),
  disponivel: z.number(),
  reservado: z.number(),
  vendido: z.number(),
  revisar_manualmente: z.number(),
  inconsistencias: z.array(z.string()),
});

export type LogExecucao = z.infer<typeof LogExecucaoSchema>;

export const ToolInputSchema = z.object({
  unidades: z.array(UnidadeOrbitSchema),
  log: LogExecucaoSchema,
});

export type ToolInput = z.infer<typeof ToolInputSchema>;
