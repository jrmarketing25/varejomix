import { NextResponse, type NextRequest } from "next/server";
import { checkPersistentRateLimit } from "@/lib/admin/rate-limit";
import {
  ADMIN_NO_STORE_HEADERS,
  adminLoginSchema,
  sanitizeAdminNextPath,
} from "@/lib/admin/security";
import { extractClientFingerprint } from "@/lib/admin/server-crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const { ipHash, userAgent } = extractClientFingerprint(request);

  const rateLimit = await checkPersistentRateLimit({
    bucket: "admin_login",
    keyHash: ipHash,
    maxAttempts: 5,
    windowSeconds: 900,
    failClosed: false,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        message:
          "Muitas tentativas de autenticação. Aguarde alguns minutos antes de tentar novamente.",
      },
      {
        status: 429,
        headers: {
          ...ADMIN_NO_STORE_HEADERS,
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      },
    );
  }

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
    const adminClient = createSupabaseAdminClient();
    if (adminClient) {
      const { data: userData } = await supabase.auth.getUser();
      try {
        await adminClient.rpc("admin_record_audit_log", {
          p_actor_user_id: userData.user?.id ?? null,
          p_actor_role: null,
          p_action: "auth.login_denied_not_admin",
          p_entity_type: "admin_users",
          p_entity_id: userData.user?.id ?? null,
          p_ip_hash: ipHash,
          p_user_agent: userAgent,
          p_metadata: { reason: authResult.reason },
        });
      } catch {
        // Auditoria não deve sobrescrever o bloqueio 403
      }
    }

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
