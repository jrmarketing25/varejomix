import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_NO_STORE_HEADERS, sanitizeAdminNextPath } from "@/lib/admin/security";
import { getPublicSupabaseEnv } from "./env";

function applyAdminCacheHeaders(response: NextResponse): NextResponse {
  Object.entries(ADMIN_NO_STORE_HEADERS).forEach(([key, value]) => {
    response.headers.set(key, value);
  });
  return response;
}

/**
 * Atualiza cookies de sessão Supabase no pipeline de requisições do Next.js.
 * - Preserva visitas anônimas à homepage sem chamadas de rede desnecessárias.
 * - Redireciona visitantes sem cookie de sessão em `/admin/*` para `/admin/login`.
 * - A autorização real permanece garantida no servidor em todas as rotas/APIs.
 */
export async function updateSupabaseSession(
  request: NextRequest,
): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const isAdminPage = pathname.startsWith("/admin");
  const isPublicAdminPage =
    pathname === "/admin/login" || pathname === "/admin/cadastro";
  const isAdminRoute = isAdminPage || pathname.startsWith("/api/admin");

  const hasSupabaseSessionCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-"));

  if (isAdminPage && !isPublicAdminPage && !hasSupabaseSessionCookie) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/admin/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", sanitizeAdminNextPath(`${pathname}${search}`));
    return applyAdminCacheHeaders(NextResponse.redirect(loginUrl));
  }

  const env = getPublicSupabaseEnv();
  if (!env) {
    const nextRes = NextResponse.next({ request });
    return isAdminRoute ? applyAdminCacheHeaders(nextRes) : nextRes;
  }

  if (!hasSupabaseSessionCookie) {
    const nextRes = NextResponse.next({ request });
    return isAdminRoute ? applyAdminCacheHeaders(nextRes) : nextRes;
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
    if (isAdminRoute) {
      await supabase.auth.getUser();
    } else {
      await supabase.auth.getClaims();
    }
  } catch {
    // Falha transitória de rede não deve quebrar a renderização de rotas públicas;
    // rotas administrativas revalidam identidade no servidor via getVerifiedAdmin().
  }

  return isAdminRoute ? applyAdminCacheHeaders(response) : response;
}
