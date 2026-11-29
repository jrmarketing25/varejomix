import { z } from "zod";
import type { AdminRole } from "@/lib/admin/roles";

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
