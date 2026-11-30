import "server-only";

import type { AdminIdentity } from "@/lib/admin/roles";
import { extractClientFingerprint } from "@/lib/admin/server-crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function recordAdminActionAudit(input: {
  actor: AdminIdentity;
  action: string;
  entityType: string;
  entityId?: string | null;
  request?: Request;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return;
  }

  const fingerprint = input.request
    ? extractClientFingerprint(input.request)
    : { ipHash: "internal", userAgent: "server-action" };

  try {
    await adminClient.rpc("admin_record_audit_log", {
      p_actor_user_id: input.actor.userId,
      p_actor_role: input.actor.role,
      p_action: input.action,
      p_entity_type: input.entityType,
      p_entity_id: input.entityId ?? null,
      p_ip_hash: fingerprint.ipHash,
      p_user_agent: fingerprint.userAgent,
      p_metadata: input.metadata ?? {},
    });
  } catch {
    // Auditoria é best-effort pós-operação para não interromper mutação já confirmada.
  }
}
