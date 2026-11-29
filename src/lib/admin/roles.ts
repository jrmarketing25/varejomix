/**
 * Definições isomórficas de papéis administrativos (`public.admin_users.role`)
 * e suas capacidades esperadas. Não contém segredos nem lógica de servidor.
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
