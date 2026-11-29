import { type AdminRole } from "@/lib/admin/roles";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/supabase/admin-auth";

export interface AdminOperatorRecord {
  userId: string;
  displayName: string | null;
  email: string | null;
  role: AdminRole;
  isActive: boolean;
  grantedBy: string | null;
  createdAt: string;
  updatedAt: string;
  isLastActiveAdmin: boolean;
  isCurrentOperator: boolean;
}

export type ListAdminOperatorsResult =
  | {
      ok: true;
      operators: AdminOperatorRecord[];
      activeAdminCount: number;
    }
  | {
      ok: false;
      reason: "requires_server_credentials" | "query_failed";
      message: string;
    };

export type MutateOperatorResult =
  | { ok: true; userId: string }
  | {
      ok: false;
      status: 400 | 403 | 404 | 409 | 500 | 503;
      message: string;
    };

function assertServerOnlyContext(): void {
  if (typeof window !== "undefined") {
    throw new Error("admin-users.service.ts só pode ser executado no servidor.");
  }
}

interface AdminUserDbRow {
  user_id: string;
  role: AdminRole;
  is_active: boolean;
  granted_by: string | null;
  display_name: string | null;
  created_at: string;
  updated_at: string;
}

export async function listAdminOperators(): Promise<ListAdminOperatorsResult> {
  assertServerOnlyContext();
  const currentAdmin = await requireAdmin(["admin"]);

  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return {
      ok: false,
      reason: "requires_server_credentials",
      message:
        "Credencial privilegiada de servidor ainda não habilitada neste ambiente para listar usuários e e-mails do Supabase Auth.",
    };
  }

  const { data: rows, error: dbError } = await adminClient
    .from("admin_users")
    .select(
      "user_id, role, is_active, granted_by, display_name, created_at, updated_at",
    )
    .order("created_at", { ascending: true })
    .returns<AdminUserDbRow[]>();

  if (dbError || !rows) {
    return {
      ok: false,
      reason: "query_failed",
      message: "Não foi possível carregar os operadores administrativos no momento.",
    };
  }

  const emailByUserId = new Map<string, string | null>();
  const nameByUserId = new Map<string, string | null>();

  try {
    const { data: authList } = await adminClient.auth.admin.listUsers({
      page: 1,
      perPage: 200,
    });
    for (const authUser of authList?.users ?? []) {
      emailByUserId.set(authUser.id, authUser.email ?? null);
      const rawMetaName = authUser.user_metadata?.full_name;
      nameByUserId.set(
        authUser.id,
        typeof rawMetaName === "string" && rawMetaName.trim()
          ? rawMetaName.trim()
          : null,
      );
    }
  } catch {
    // Se a listagem do GoTrue falhar temporariamente, mantém dados reais de public.admin_users.
  }

  const activeAdminCount = rows.filter(
    (row) => row.role === "admin" && row.is_active,
  ).length;

  const operators: AdminOperatorRecord[] = rows.map((row) => ({
    userId: row.user_id,
    displayName:
      row.display_name ?? nameByUserId.get(row.user_id) ?? null,
    email: emailByUserId.get(row.user_id) ?? null,
    role: row.role,
    isActive: row.is_active,
    grantedBy: row.granted_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    isLastActiveAdmin:
      row.role === "admin" && row.is_active && activeAdminCount <= 1,
    isCurrentOperator: row.user_id === currentAdmin.userId,
  }));

  return {
    ok: true,
    operators,
    activeAdminCount,
  };
}

export async function createAdminOperator(input: {
  fullName: string;
  email: string;
  password: string;
  role: AdminRole;
  ipHash: string;
  userAgent: string;
}): Promise<MutateOperatorResult> {
  assertServerOnlyContext();
  const actor = await requireAdmin(["admin"]);

  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return {
      ok: false,
      status: 503,
      message: "Credencial privilegiada de servidor indisponível neste ambiente.",
    };
  }

  // SMTP transacional ainda pendente na HospedeAqui: não envia convite por e-mail;
  // cria usuário com senha forte definida pelo operador admin e registra vínculo auditado.
  const { data: createdAuth, error: createAuthError } =
    await adminClient.auth.admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: true,
      user_metadata: {
        full_name: input.fullName,
      },
    });

  if (createAuthError || !createdAuth.user?.id) {
    return {
      ok: false,
      status: 400,
      message:
        "Não foi possível criar o usuário no Supabase Auth. Verifique se o e-mail já não está cadastrado.",
    };
  }

  const targetUserId = createdAuth.user.id;

  const { error: linkError } = await adminClient.rpc(
    "admin_create_operator_link",
    {
      p_actor_user_id: actor.userId,
      p_target_user_id: targetUserId,
      p_role: input.role,
      p_display_name: input.fullName,
      p_ip_hash: input.ipHash,
      p_user_agent: input.userAgent,
    },
  );

  if (linkError) {
    let deleteSucceeded = false;
    try {
      const { error: deleteErr } = await adminClient.auth.admin.deleteUser(targetUserId);
      deleteSucceeded = !deleteErr;
    } catch {
      deleteSucceeded = false;
    }

    if (!deleteSucceeded) {
      try {
        await adminClient.rpc("admin_record_audit_log", {
          p_actor_user_id: actor.userId,
          p_actor_role: "admin",
          p_action: "admin_user.compensation_failed",
          p_entity_type: "auth.users",
          p_entity_id: targetUserId,
          p_ip_hash: input.ipHash,
          p_user_agent: input.userAgent,
          p_metadata: { reason: "delete_orphan_auth_user_failed" },
        });
      } catch {
        // Sem vazamento de erro interno
      }
    }

    return {
      ok: false,
      status: 500,
      message: deleteSucceeded
        ? "Falha ao vincular o novo operador. Nenhuma conta parcial foi mantida."
        : "Falha ao vincular operador e limpar usuário no Auth. Evento registrado na auditoria para remoção manual.",
    };
  }

  return { ok: true, userId: targetUserId };
}

export async function updateAdminOperator(input: {
  targetUserId: string;
  role: AdminRole;
  isActive: boolean;
  displayName?: string;
  ipHash: string;
  userAgent: string;
}): Promise<MutateOperatorResult> {
  assertServerOnlyContext();
  const actor = await requireAdmin(["admin"]);

  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return {
      ok: false,
      status: 503,
      message: "Credencial privilegiada de servidor indisponível neste ambiente.",
    };
  }

  const { error: updateError } = await adminClient.rpc(
    "admin_update_operator",
    {
      p_actor_user_id: actor.userId,
      p_target_user_id: input.targetUserId,
      p_new_role: input.role,
      p_new_is_active: input.isActive,
      p_display_name: input.displayName ?? null,
      p_ip_hash: input.ipHash,
      p_user_agent: input.userAgent,
    },
  );

  if (updateError) {
    const rawMsg = updateError.message || "";
    if (rawMsg.includes("LAST_ACTIVE_ADMIN_PROTECTED")) {
      return {
        ok: false,
        status: 409,
        message:
          "Operação bloqueada: não é permitido desativar ou rebaixar o último administrador ativo.",
      };
    }
    if (rawMsg.includes("OPERATOR_NOT_FOUND")) {
      return {
        ok: false,
        status: 404,
        message: "Operador administrativo não encontrado.",
      };
    }
    if (rawMsg.includes("ACTOR_NOT_AUTHORIZED")) {
      return {
        ok: false,
        status: 403,
        message: "Sem permissão administrativa para alterar operadores.",
      };
    }
    return {
      ok: false,
      status: 500,
      message: "Não foi possível atualizar o operador no momento.",
    };
  }

  return { ok: true, userId: input.targetUserId };
}
