import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getPublicSupabaseEnv } from "./env";

/**
 * Cria cliente Supabase server-side respeitando cookies de sessão do Next.js App Router.
 * Não utiliza service_role; operações privilegiadas ficarão isoladas após aprovação da fase de banco.
 */
export async function createServerSupabaseClient(): Promise<SupabaseClient | null> {
  const env = getPublicSupabaseEnv();
  if (!env) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(
        cookiesToSet: Array<{
          name: string;
          value: string;
          options: CookieOptions;
        }>,
      ) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Ignorado em Server Components onde cookies são somente leitura.
        }
      },
    },
  });
}
