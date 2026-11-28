import { getVerifiedUser } from "./auth";
import { createServerSupabaseClient } from "./server";

/**
 * Perfis administrativos aceitos em `public.admin_users.role`.
 */
export const ADMIN_ROLES = [
  "admin",
  "catalog",
  "expedition",
  "finance_fiscal",
  "support",
] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];

/**
 * Escopos operacionais por função administrativa (princípio do menor privilégio).
 */
export const ADMIN_ROLE_CAPABILITIES: Record<AdminRole, readonly string[]> = {
  admin: [
    "admin:manage_roles",
    "catalog:read",
    "catalog:write",
    "inventory:adjust",
    "expedition:fulfill",
    "finance:read",
    "support:read",
  ],
  catalog: ["catalog:read", "catalog:write"],
  expedition: ["inventory:read", "inventory:entry", "expedition:fulfill"],
  finance_fiscal: ["finance:read", "fiscal:read"],
  support: ["support:read", "orders:read"],
};

export interface AdminIdentity {
  userId: string;
  email: string | null;
  role: AdminRole;
  isActive: true;
}

export type AdminAuthFailureReason =
  | "unconfigured"
  | "unauthenticated"
  | "not_admin"
  | "forbidden_role";

export type AdminAuthResult =
  | { ok: true; admin: AdminIdentity }
  | { ok: false; reason: AdminAuthFailureReason; status: 401 | 403 | 503 };

/**
 * Erro lançado por `requireAdmin()` quando a sessão é inválida ou não possui permissão.
 */
export class AdminAuthorizationError extends Error {
  readonly reason: AdminAuthFailureReason;
  readonly status: 401 | 403 | 503;

  constructor(reason: AdminAuthFailureReason, status: 401 | 403 | 503, message: string) {
    super(message);
    this.name = "AdminAuthorizationError";
    this.reason = reason;
    this.status = status;
  }
}

interface AdminUsersRow {
  user_id: string;
  role: string;
  is_active: boolean;
}

function isAdminRole(value: string): value is AdminRole {
  return (ADMIN_ROLES as readonly string[]).includes(value);
}

function assertServerOnlyContext(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "admin-auth.ts só pode ser executado no servidor (Server Components, Route Handlers ou Server Actions).",
    );
  }
}

/**
 * Verifica identidade real no Supabase Auth (`getUser()`) e autorização ativa
 * em `public.admin_users` via política RLS `admin_users_read_self`.
 * Nunca utiliza `getSession()`, metadados editáveis do cliente ou `supabase.rpc` em `private`.
 */
export async function getVerifiedAdmin(
  allowedRoles?: readonly AdminRole[],
): Promise<AdminAuthResult> {
  assertServerOnlyContext();

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { ok: false, reason: "unconfigured", status: 503 };
  }

  const user = await getVerifiedUser();
  if (!user) {
    return { ok: false, reason: "unauthenticated", status: 401 };
  }

  const { data, error } = await supabase
    .from("admin_users")
    .select("user_id, role, is_active")
    .eq("user_id", user.id)
    .eq("is_active", true)
    .maybeSingle<AdminUsersRow>();

  if (error || !data || data.user_id !== user.id || data.is_active !== true) {
    return { ok: false, reason: "not_admin", status: 403 };
  }

  if (!isAdminRole(data.role)) {
    return { ok: false, reason: "not_admin", status: 403 };
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(data.role)) {
    return { ok: false, reason: "forbidden_role", status: 403 };
  }

  return {
    ok: true,
    admin: {
      userId: user.id,
      email: user.email ?? null,
      role: data.role,
      isActive: true,
    },
  };
}

/**
 * Exige sessão administrativa válida no servidor, lançando `AdminAuthorizationError`
 * com o status HTTP apropriado caso o acesso deva ser negado.
 */
export async function requireAdmin(
  allowedRoles?: readonly AdminRole[],
): Promise<AdminIdentity> {
  const result = await getVerifiedAdmin(allowedRoles);
  if (!result.ok) {
    const messages: Record<AdminAuthFailureReason, string> = {
      unconfigured: "Serviço de autenticação administrativa não configurado.",
      unauthenticated: "Autenticação obrigatória para acessar recurso administrativo.",
      not_admin: "Usuário autenticado sem vínculo administrativo ativo.",
      forbidden_role: "Perfil administrativo sem permissão para esta operação.",
    };
    throw new AdminAuthorizationError(
      result.reason,
      result.status,
      messages[result.reason],
    );
  }

  return result.admin;
}
