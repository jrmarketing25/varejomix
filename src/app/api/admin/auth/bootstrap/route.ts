import { NextResponse, type NextRequest } from "next/server";
import { checkPersistentRateLimit } from "@/lib/admin/rate-limit";
import {
  ADMIN_NO_STORE_HEADERS,
  adminBootstrapSchema,
} from "@/lib/admin/security";
import {
  constantTimeSecretMatch,
  extractClientFingerprint,
  hashValueSha256,
} from "@/lib/admin/server-crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";
import { getAdminBootstrapSecret } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const GENERIC_BOOTSTRAP_DENIED_MESSAGE =
  "Cadastro inicial não autorizado ou indisponível.";

async function compensateBootstrapFailure(params: {
  adminClient: NonNullable<ReturnType<typeof createSupabaseAdminClient>>;
  lockToken: string;
  createdAuthUserId: string | null;
  failureReason: string;
  ipHash: string;
  userAgent: string;
}): Promise<void> {
  const { adminClient, lockToken, createdAuthUserId, failureReason, ipHash, userAgent } = params;

  if (createdAuthUserId) {
    let deleteSucceeded = false;
    try {
      const { error: deleteError } = await adminClient.auth.admin.deleteUser(createdAuthUserId);
      deleteSucceeded = !deleteError;
    } catch {
      deleteSucceeded = false;
    }

    if (!deleteSucceeded) {
      try {
        await adminClient.rpc("admin_mark_bootstrap_compensation_failed", {
          p_lock_token: lockToken,
          p_orphan_user_id: createdAuthUserId,
          p_failure_reason: failureReason,
          p_ip_hash: ipHash,
          p_user_agent: userAgent,
        });
      } catch {
        // Sem vazamento de erro interno
      }
      return;
    }
  }

  try {
    await adminClient.rpc("admin_release_bootstrap_lock", {
      p_lock_token: lockToken,
      p_failure_reason: failureReason,
      p_ip_hash: ipHash,
      p_user_agent: userAgent,
    });
  } catch {
    // Sem vazamento de erro interno
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const { ipHash, userAgent } = extractClientFingerprint(request);

  // 1. Limitação persistente obrigatória (fail-closed)
  const rateLimit = await checkPersistentRateLimit({
    bucket: "admin_bootstrap",
    keyHash: ipHash,
    maxAttempts: 5,
    windowSeconds: 900,
    failClosed: true,
  });

  if (rateLimit.unavailable) {
    return NextResponse.json(
      { ok: false, message: "Cadastro inicial indisponível neste ambiente." },
      { status: 503, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        message: "Muitas tentativas registradas. Aguarde antes de tentar novamente.",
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

  // 2. Validação do formulário com Zod
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Requisição inválida." },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const parsed = adminBootstrapSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Dados de cadastro inválidos.";
    return NextResponse.json(
      { ok: false, message: firstIssue },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  // 3. Verificação fail-closed das credenciais exclusivas de servidor
  const adminClient = createSupabaseAdminClient();
  const expectedSecret = getAdminBootstrapSecret();
  if (!adminClient || !expectedSecret) {
    return NextResponse.json(
      { ok: false, message: "Cadastro inicial indisponível neste ambiente." },
      { status: 503, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  // 4. Comparação em tempo constante do segredo de uso único (sem vazar estado da instalação)
  if (!constantTimeSecretMatch(parsed.data.bootstrapSecret, expectedSecret)) {
    try {
      await adminClient.rpc("admin_record_audit_log", {
        p_actor_user_id: null,
        p_actor_role: null,
        p_action: "bootstrap.rejected_secret",
        p_entity_type: "admin_bootstrap_state",
        p_entity_id: "singleton",
        p_ip_hash: ipHash,
        p_user_agent: userAgent,
        p_metadata: {},
      });
    } catch {
      // Sem vazamento de erro interno
    }

    return NextResponse.json(
      { ok: false, message: GENERIC_BOOTSTRAP_DENIED_MESSAGE },
      { status: 403, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const secretHash = hashValueSha256(parsed.data.bootstrapSecret);

  // 5. Reserva atômica singleton contra corridas simultâneas e reabertura após conclusão
  const { data: claimData, error: claimError } = await adminClient.rpc(
    "admin_claim_bootstrap",
    {
      p_secret_hash: secretHash,
      p_lease_seconds: 60,
    },
  );

  const claimRow = Array.isArray(claimData)
    ? (claimData[0] as
        | { claimed?: boolean; reason?: string; lock_token?: string | null }
        | undefined)
    : undefined;

  if (claimError || !claimRow?.claimed || !claimRow.lock_token) {
    return NextResponse.json(
      { ok: false, message: GENERIC_BOOTSTRAP_DENIED_MESSAGE },
      { status: 403, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const lockToken = claimRow.lock_token;
  let createdAuthUserId: string | null = null;

  try {
    // 6. Criação oficial via Supabase Auth Admin API (confirmação restrita ao bootstrap autorizado)
    const { data: createdAuth, error: createAuthError } =
      await adminClient.auth.admin.createUser({
        email: parsed.data.email,
        password: parsed.data.password,
        email_confirm: true,
        user_metadata: {
          full_name: parsed.data.fullName,
        },
      });

    if (createAuthError || !createdAuth.user?.id) {
      await adminClient.rpc("admin_release_bootstrap_lock", {
        p_lock_token: lockToken,
        p_failure_reason: "auth_create_failed",
        p_ip_hash: ipHash,
        p_user_agent: userAgent,
      });

      return NextResponse.json(
        {
          ok: false,
          message: "Não foi possível concluir o cadastro com os dados informados.",
        },
        { status: 400, headers: ADMIN_NO_STORE_HEADERS },
      );
    }

    createdAuthUserId = createdAuth.user.id;

    // 7. Persistência atômica em public.admin_users + fechamento definitivo do bootstrap + auditoria
    const { data: completed, error: completeError } = await adminClient.rpc(
      "admin_complete_bootstrap",
      {
        p_lock_token: lockToken,
        p_user_id: createdAuthUserId,
        p_display_name: parsed.data.fullName,
        p_secret_hash: secretHash,
        p_ip_hash: ipHash,
        p_user_agent: userAgent,
      },
    );

    if (completeError || completed !== true) {
      await compensateBootstrapFailure({
        adminClient,
        lockToken,
        createdAuthUserId,
        failureReason: "db_complete_failed",
        ipHash,
        userAgent,
      });

      return NextResponse.json(
        {
          ok: false,
          message:
            "Falha ao finalizar o vínculo administrativo. Nenhuma sessão foi liberada.",
        },
        { status: 500, headers: ADMIN_NO_STORE_HEADERS },
      );
    }
  } catch {
    await compensateBootstrapFailure({
      adminClient,
      lockToken,
      createdAuthUserId,
      failureReason: "unexpected_exception",
      ipHash,
      userAgent,
    });

    return NextResponse.json(
      { ok: false, message: "Falha interna ao processar o cadastro inicial." },
      { status: 500, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  // 8. Autentica a sessão SSR via cookies somente após confirmar vínculo em public.admin_users
  const ssrSupabase = await createServerSupabaseClient();
  if (!ssrSupabase) {
    return NextResponse.json(
      {
        ok: true,
        redirectTo: "/admin/login",
      },
      { status: 201, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  await ssrSupabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  const verifiedAdmin = await getVerifiedAdmin();
  if (!verifiedAdmin.ok) {
    return NextResponse.json(
      {
        ok: true,
        redirectTo: "/admin/login",
      },
      { status: 201, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      redirectTo: "/admin",
      role: verifiedAdmin.admin.role,
    },
    { status: 201, headers: ADMIN_NO_STORE_HEADERS },
  );
}
