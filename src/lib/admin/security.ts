import { z } from "zod";
import { ADMIN_ROLES, type AdminRole } from "@/lib/admin/roles";

export const PASSWORD_REQUIREMENT_CHECKS = [
  { id: "min_length", label: "Mínimo de 12 caracteres", test: (v: string) => v.length >= 12 },
  { id: "upper", label: "Pelo menos 1 letra maiúscula", test: (v: string) => /[A-Z]/.test(v) },
  { id: "lower", label: "Pelo menos 1 letra minúscula", test: (v: string) => /[a-z]/.test(v) },
  { id: "digit", label: "Pelo menos 1 número", test: (v: string) => /\d/.test(v) },
  {
    id: "special",
    label: "Pelo menos 1 caractere especial",
    test: (v: string) => /[^A-Za-z0-9\s]/.test(v),
  },
] as const;

export const strongAdminPasswordSchema = z
  .string()
  .min(12, "A senha deve ter pelo menos 12 caracteres.")
  .max(128, "A senha excede o limite de 128 caracteres.")
  .refine((v) => /[A-Z]/.test(v), "A senha deve conter ao menos 1 letra maiúscula.")
  .refine((v) => /[a-z]/.test(v), "A senha deve conter ao menos 1 letra minúscula.")
  .refine((v) => /\d/.test(v), "A senha deve conter ao menos 1 número.")
  .refine(
    (v) => /[^A-Za-z0-9\s]/.test(v),
    "A senha deve conter ao menos 1 caractere especial.",
  );

export const adminBootstrapSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(3, "Informe seu nome completo.")
      .max(120, "Nome completo muito longo."),
    email: z
      .string()
      .trim()
      .min(1, "Informe o e-mail do proprietário.")
      .email("Informe um e-mail válido.")
      .max(254, "E-mail inválido."),
    password: strongAdminPasswordSchema,
    confirmPassword: z.string().min(1, "Confirme sua senha."),
    bootstrapSecret: z
      .string()
      .trim()
      .min(16, "Informe a chave de autorização da instalação.")
      .max(256, "Chave de autorização inválida."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "A confirmação de senha não confere.",
  });

export type AdminBootstrapInput = z.infer<typeof adminBootstrapSchema>;

export const adminCreateOperatorSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(3, "Informe o nome completo do operador.")
    .max(120, "Nome muito longo."),
  email: z
    .string()
    .trim()
    .min(1, "Informe o e-mail do operador.")
    .email("Informe um e-mail válido.")
    .max(254, "E-mail inválido."),
  password: strongAdminPasswordSchema,
  role: z.enum(ADMIN_ROLES),
});

export const adminUpdateOperatorSchema = z.object({
  role: z.enum(ADMIN_ROLES),
  isActive: z.boolean(),
  displayName: z
    .string()
    .trim()
    .min(3, "Nome deve ter pelo menos 3 caracteres.")
    .max(120, "Nome muito longo.")
    .optional(),
});

export const adminUuidSchema = z.string().uuid("Identificador de operador inválido.");

export const adminLoginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Informe o e-mail do operador.")
    .email("Informe um e-mail válido.")
    .max(254, "E-mail inválido."),
  password: z
    .string()
    .min(6, "Informe uma senha com pelo menos 6 caracteres.")
    .max(128, "Senha excede o limite permitido."),
  next: z.string().optional(),
});

export type AdminLoginInput = z.infer<typeof adminLoginSchema>;

/**
 * Headers de cache privado para respostas e rotas administrativas.
 * Evita compartilhamento em CDN/proxies ou retenção indevida em cache.
 */
export const ADMIN_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
} as const;

/**
 * Sanitiza parâmetro de redirecionamento pós-login administrativo para evitar Open Redirect.
 * Aceita apenas caminhos relativos dentro de `/admin` (exceto `/admin/login`).
 */
export function sanitizeAdminNextPath(rawNext: string | null | undefined): string {
  if (!rawNext) {
    return "/admin";
  }

  const trimmed = rawNext.trim();
  if (
    !trimmed.startsWith("/admin") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    trimmed.includes("://") ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return "/admin";
  }

  try {
    const parsed = new URL(trimmed, "https://varejomix.invalid");
    if (parsed.origin !== "https://varejomix.invalid") {
      return "/admin";
    }
    if (!parsed.pathname.startsWith("/admin") || parsed.pathname === "/admin/login") {
      return "/admin";
    }
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return "/admin";
  }
}

/**
 * Contrato planejado para a trilha de auditoria administrativa (fase futura de escrita).
 */
export interface AdminAuditEventContract {
  actorUserId: string;
  actorRole: AdminRole;
  action: string;
  entityType: string;
  entityId: string | null;
  ipHash: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown>;
  occurredAt: string;
}
