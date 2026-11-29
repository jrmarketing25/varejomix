import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_NO_STORE_HEADERS, adminLoginSchema, sanitizeAdminNextPath } from "@/lib/admin/security";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Requisição inválida." },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const parsed = adminLoginSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Credenciais inválidas.";
    return NextResponse.json(
      { ok: false, message: firstIssue },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      {
        ok: false,
        message: "Serviço de autenticação não configurado neste ambiente.",
      },
      { status: 503, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (signInError) {
    return NextResponse.json(
      { ok: false, message: "E-mail ou senha inválidos." },
      { status: 401, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const authResult = await getVerifiedAdmin();
  if (!authResult.ok) {
    return NextResponse.json(
      {
        ok: false,
        reason: authResult.reason,
        message:
          "Sua conta foi autenticada, mas não possui vínculo administrativo ativo na VarejoMix.",
      },
      { status: authResult.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const redirectTo = sanitizeAdminNextPath(parsed.data.next);
  return NextResponse.json(
    {
      ok: true,
      redirectTo,
      role: authResult.admin.role,
    },
    { status: 200, headers: ADMIN_NO_STORE_HEADERS },
  );
}
