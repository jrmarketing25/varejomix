export {
  getPublicSupabaseEnv,
  getServerSupabaseAdminEnv,
  isSupabaseConfigured,
  type PublicSupabaseEnv,
  type ServerSupabaseAdminEnv,
} from "./supabase/env";

const DEFAULT_SITE_URL = "http://localhost:3000";

/**
 * Retorna a URL pública base da loja sem barra final.
 */
export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) {
    return DEFAULT_SITE_URL;
  }

  try {
    const parsed = new URL(raw);
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return DEFAULT_SITE_URL;
  }
}
