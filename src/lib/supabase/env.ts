import { z } from "zod";

const publicSupabaseEnvSchema = z.object({
  url: z
    .string()
    .url("NEXT_PUBLIC_SUPABASE_URL deve ser uma URL válida da API Supabase.")
    .refine(
      (value) => !value.includes("/project/"),
      "NEXT_PUBLIC_SUPABASE_URL não pode apontar para o painel do Supabase Studio.",
    ),
  anonKey: z
    .string()
    .min(1, "NEXT_PUBLIC_SUPABASE_ANON_KEY não pode estar vazia."),
});

export type PublicSupabaseEnv = z.infer<typeof publicSupabaseEnvSchema>;

/**
 * Lê e valida apenas variáveis públicas do Supabase.
 * Retorna null quando não configurado, permitindo build local sem credenciais.
 */
export function getPublicSupabaseEnv(): PublicSupabaseEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    return null;
  }

  return publicSupabaseEnvSchema.parse({ url, anonKey });
}
