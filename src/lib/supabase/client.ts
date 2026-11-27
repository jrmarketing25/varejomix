import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getPublicSupabaseEnv } from "./env";

/**
 * Cria cliente Supabase para uso no navegador apenas quando as credenciais públicas existirem.
 */
export function createBrowserSupabaseClient(): SupabaseClient | null {
  const env = getPublicSupabaseEnv();
  if (!env) {
    return null;
  }

  return createBrowserClient(env.url, env.anonKey);
}
