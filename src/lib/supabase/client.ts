import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getPublicSupabaseEnv } from "./env";

let browserClient: SupabaseClient | null = null;

/**
 * Cria (ou reutiliza) o cliente Supabase para navegador com gestão de cookies via @supabase/ssr.
 * Retorna null quando as variáveis públicas do API Gateway ainda não estão configuradas.
 */
export function createBrowserSupabaseClient(): SupabaseClient | null {
  if (typeof window === "undefined") {
    return null;
  }

  if (browserClient) {
    return browserClient;
  }

  const env = getPublicSupabaseEnv();
  if (!env) {
    return null;
  }

  browserClient = createBrowserClient(env.url, env.anonKey);
  return browserClient;
}
