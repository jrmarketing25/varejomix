import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getServerSupabaseAdminEnv } from "./env";

/**
 * Cliente administrativo exclusivo de servidor para rotinas privilegiadas futuras
 * (ex.: webhooks de pagamento, jobs e operações internas após autorização server-side).
 * Nunca deve ser importado em Client Components ou enviado ao navegador.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  if (typeof window !== "undefined") {
    throw new Error(
      "createSupabaseAdminClient() não pode ser executado no navegador.",
    );
  }

  const env = getServerSupabaseAdminEnv();
  if (!env) {
    return null;
  }

  return createClient(env.url, env.serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
