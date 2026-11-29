import { z } from "zod";

const STUDIO_PATH_PATTERN = /\/(project|studio)(\/|$)/i;
const INTERNAL_PG_HOST_PATTERN = /^(postgres|postgresql|127\.0\.0\.1|localhost)$/i;

const supabaseUrlSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/\/+$/, ""))
  .superRefine((value, ctx) => {
    if (/^postgres(ql)?:\/\//i.test(value)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "NEXT_PUBLIC_SUPABASE_URL deve ser a URL HTTPS/HTTP do API Gateway do Supabase, nunca uma string postgres://.",
      });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(value);
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "NEXT_PUBLIC_SUPABASE_URL deve ser uma URL válida do API Gateway Supabase.",
      });
      return;
    }

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "NEXT_PUBLIC_SUPABASE_URL deve utilizar protocolo http ou https.",
      });
    }

    if (STUDIO_PATH_PATTERN.test(parsed.pathname)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "NEXT_PUBLIC_SUPABASE_URL não pode apontar para o Supabase Studio (/project/ ou /studio).",
      });
    }

    if (parsed.port === "5432" || INTERNAL_PG_HOST_PATTERN.test(parsed.hostname)) {
      if (parsed.port === "5432" || parsed.hostname.toLowerCase() === "postgres") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "NEXT_PUBLIC_SUPABASE_URL não pode usar o host interno postgres:5432.",
        });
      }
    }
  });

const publicSupabaseEnvSchema = z.object({
  url: supabaseUrlSchema,
  anonKey: z
    .string()
    .trim()
    .min(
      1,
      "NEXT_PUBLIC_SUPABASE_ANON_KEY (ou NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) não pode estar vazia.",
    ),
});

const serverSupabaseAdminEnvSchema = z.object({
  url: supabaseUrlSchema,
  serviceRoleKey: z
    .string()
    .trim()
    .min(1, "SUPABASE_SERVICE_ROLE_KEY não pode estar vazia."),
});

export type PublicSupabaseEnv = z.infer<typeof publicSupabaseEnvSchema>;
export type ServerSupabaseAdminEnv = z.infer<typeof serverSupabaseAdminEnvSchema>;

function readPublicKeyFromEnv(): string | undefined {
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (anonKey) return anonKey;

  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  return publishableKey || undefined;
}

/**
 * Lê e valida apenas variáveis públicas do API Gateway Supabase.
 * Retorna null quando ainda não configuradas, preservando o build e a homepage sem credenciais.
 */
export function getPublicSupabaseEnv(): PublicSupabaseEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = readPublicKeyFromEnv();

  if (!url || !anonKey) {
    return null;
  }

  return publicSupabaseEnvSchema.parse({ url, anonKey });
}

/**
 * Indica de forma segura (sem lançar exceções) se a configuração pública mínima é válida.
 */
export function isSupabaseConfigured(): boolean {
  try {
    return getPublicSupabaseEnv() !== null;
  } catch {
    return false;
  }
}

/**
 * Lê credenciais privilegiadas exclusivas de servidor.
 * Nunca deve ser importada ou executada no navegador.
 */
export function getServerSupabaseAdminEnv(): ServerSupabaseAdminEnv | null {
  if (typeof window !== "undefined") {
    throw new Error(
      "Credenciais administrativas do Supabase só podem ser acessadas no servidor.",
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceRoleKey) {
    return null;
  }

  return serverSupabaseAdminEnvSchema.parse({ url, serviceRoleKey });
}

/**
 * Lê o segredo de uso único para autorização do cadastro inicial administrativo (/admin/cadastro).
 * Exige mínimo de 32 caracteres aleatórios e nunca pode ser exposto ao navegador.
 */
export function getAdminBootstrapSecret(): string | null {
  if (typeof window !== "undefined") {
    throw new Error(
      "ADMIN_BOOTSTRAP_SECRET só pode ser lido no servidor.",
    );
  }

  const secret = process.env.ADMIN_BOOTSTRAP_SECRET?.trim();
  if (!secret || secret.length < 32) {
    return null;
  }

  return secret;
}
