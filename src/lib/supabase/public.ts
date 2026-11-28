import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getPublicSupabaseEnv } from "./env";

/**
 * Cliente anônimo sem persistência de sessão ou leitura de cookies.
 * Indicado para futuras leituras públicas de catálogo em Server Components.
 */
export function createPublicSupabaseClient(): SupabaseClient | null {
  const env = getPublicSupabaseEnv();
  if (!env) {
    return null;
  }

  return createClient(env.url, env.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
