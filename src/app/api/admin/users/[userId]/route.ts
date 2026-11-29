import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_NO_STORE_HEADERS,
  adminUpdateOperatorSchema,
  adminUuidSchema,
} from "@/lib/admin/security";
import { extractClientFingerprint } from "@/lib/admin/server-crypto";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";
import { updateAdminOperator } from "@/services/admin-users.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ userId: string }>;
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
): Promise<NextResponse> {
  const authResult = await getVerifiedAdmin(["admin"]);
  if (!authResult.ok) {
    return NextResponse.json(
      { ok: false, message: "Acesso administrativo não autorizado." },
      { status: authResult.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const { userId } = await context.params;
  const parsedId = adminUuidSchema.safeParse(userId);
  if (!parsedId.success) {
    return NextResponse.json(
      { ok: false, message: "Identificador de operador inválido." },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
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

  const parsedBody = adminUpdateOperatorSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    const firstIssue = parsedBody.error.issues[0]?.message ?? "Dados inválidos.";
    return NextResponse.json(
      { ok: false, message: firstIssue },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const { ipHash, userAgent } = extractClientFingerprint(request);
  const result = await updateAdminOperator({
    targetUserId: parsedId.data,
    role: parsedBody.data.role,
    isActive: parsedBody.data.isActive,
    displayName: parsedBody.data.displayName,
    ipHash,
    userAgent,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, message: result.message },
      { status: result.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    { ok: true, userId: result.userId },
    { status: 200, headers: ADMIN_NO_STORE_HEADERS },
  );
}
