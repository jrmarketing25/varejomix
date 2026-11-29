import {
  ADMIN_ROLES,
  ADMIN_ROLE_CAPABILITIES,
  type AdminRole,
} from "@/lib/admin/roles";

export type AdminNavIconKey =
  | "dashboard"
  | "products"
  | "categories"
  | "brands"
  | "inventory"
  | "orders"
  | "customers"
  | "coupons"
  | "banners"
  | "operators"
  | "settings";

export interface AdminNavItem {
  href: string;
  label: string;
  shortLabel: string;
  description: string;
  icon: AdminNavIconKey;
  allowedRoles: readonly AdminRole[];
  phase: "active" | "planned";
}

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  admin: "Administrador",
  catalog: "Catálogo",
  expedition: "Expedição",
  finance_fiscal: "Financeiro & Fiscal",
  support: "Suporte",
};

const DEFAULT_ADMIN_PAGE_META: AdminNavItem = {
  href: "/admin",
  label: "Visão Geral",
  shortLabel: "Dashboard",
  description: "Indicadores reais do catálogo e status operacional da loja.",
  icon: "dashboard",
  allowedRoles: ADMIN_ROLES,
  phase: "active",
};

export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  DEFAULT_ADMIN_PAGE_META,
  {
    href: "/admin/produtos",
    label: "Produtos",
    shortLabel: "Produtos",
    description: "Gestão de catálogo, SKUs, preços e publicação na vitrine.",
    icon: "products",
    allowedRoles: ["admin", "catalog"],
    phase: "planned",
  },
  {
    href: "/admin/categorias",
    label: "Categorias",
    shortLabel: "Categorias",
    description: "Hierarquia de departamentos, ordenação e status ativo.",
    icon: "categories",
    allowedRoles: ["admin", "catalog"],
    phase: "planned",
  },
  {
    href: "/admin/marcas",
    label: "Marcas",
    shortLabel: "Marcas",
    description: "Cadastro e ativação de marcas associadas ao catálogo.",
    icon: "brands",
    allowedRoles: ["admin", "catalog"],
    phase: "planned",
  },
  {
    href: "/admin/estoque",
    label: "Estoque",
    shortLabel: "Estoque",
    description: "Saldos por depósito, ledger append-only e reservas transacionais.",
    icon: "inventory",
    allowedRoles: ["admin", "expedition"],
    phase: "planned",
  },
  {
    href: "/admin/pedidos",
    label: "Pedidos",
    shortLabel: "Pedidos",
    description: "Fluxo de pedidos, conciliação Mercado Pago e despacho Melhor Envio.",
    icon: "orders",
    allowedRoles: ["admin", "expedition", "finance_fiscal", "support"],
    phase: "planned",
  },
  {
    href: "/admin/clientes",
    label: "Clientes",
    shortLabel: "Clientes",
    description: "Atendimento e histórico de compradores autenticados.",
    icon: "customers",
    allowedRoles: ["admin", "support"],
    phase: "planned",
  },
  {
    href: "/admin/cupons",
    label: "Cupons",
    shortLabel: "Cupons",
    description: "Regras promocionais e campanhas de desconto.",
    icon: "coupons",
    allowedRoles: ["admin", "catalog", "finance_fiscal"],
    phase: "planned",
  },
  {
    href: "/admin/banners",
    label: "Banners",
    shortLabel: "Banners",
    description: "Gestão de campanhas visuais respeitando a identidade congelada.",
    icon: "banners",
    allowedRoles: ["admin", "catalog"],
    phase: "planned",
  },
  {
    href: "/admin/usuarios",
    label: "Usuários",
    shortLabel: "Usuários",
    description: "Gestão de operadores administrativos, papéis RBAC e bloqueio de acesso.",
    icon: "operators",
    allowedRoles: ["admin"],
    phase: "active",
  },
  {
    href: "/admin/configuracoes",
    label: "Configurações",
    shortLabel: "Configurações",
    description: "Diagnóstico de segurança, RBAC, MFA e status das integrações.",
    icon: "settings",
    allowedRoles: ["admin"],
    phase: "active",
  },
];

export function canRoleAccessNavItem(role: AdminRole, item: AdminNavItem): boolean {
  return item.allowedRoles.includes(role);
}

export function getNavItemsForRole(role: AdminRole): AdminNavItem[] {
  return ADMIN_NAV_ITEMS.filter((item) => canRoleAccessNavItem(role, item));
}

export function getAdminPageMeta(pathname: string): AdminNavItem {
  const exact = ADMIN_NAV_ITEMS.find((item) => item.href === pathname);
  if (exact) {
    return exact;
  }

  const prefix = ADMIN_NAV_ITEMS.find(
    (item) => item.href !== "/admin" && pathname.startsWith(`${item.href}/`),
  );
  return prefix ?? DEFAULT_ADMIN_PAGE_META;
}

export function getRoleCapabilities(role: AdminRole): readonly string[] {
  return ADMIN_ROLE_CAPABILITIES[role];
}
