import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getPublicSupabaseEnv } from "./env";

/**
 * Atualiza cookies de sessão Supabase no pipeline de requisições do Next.js.
 * Executa apenas quando o Supabase está configurado e existe cookie de sessão (sb-*),
 * preservando visitas anônimas à homepage sem chamadas de rede desnecessárias.
 */
export async function updateSupabaseSession(
  request: NextRequest,
): Promise<NextResponse> {
  const env = getPublicSupabaseEnv();
  if (!env) {
    return NextResponse.next({ request });
  }

  const hasSupabaseSessionCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-"));

  if (!hasSupabaseSessionCookie) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: Array<{
          name: string;
          value: string;
          options: CookieOptions;
        }>,
      ) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        response = NextResponse.next({ request });

        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  try {
    await supabase.auth.getClaims();
  } catch {
    // Falha transitória de rede não deve bloquear a renderização de rotas públicas.
  }

  return response;
}
