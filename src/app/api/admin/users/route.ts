import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_NO_STORE_HEADERS,
  adminCreateOperatorSchema,
} from "@/lib/admin/security";
import { extractClientFingerprint } from "@/lib/admin/server-crypto";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";
import {
  createAdminOperator,
  listAdminOperators,
} from "@/services/admin-users.service";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const authResult = await getVerifiedAdmin(["admin"]);
  if (!authResult.ok) {
    return NextResponse.json(
      { ok: false, message: "Acesso administrativo não autorizado." },
      { status: authResult.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const listResult = await listAdminOperators();
  if (!listResult.ok) {
    const status = listResult.reason === "requires_server_credentials" ? 503 : 500;
    return NextResponse.json(
      { ok: false, reason: listResult.reason, message: listResult.message },
      { status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      operators: listResult.operators,
      activeAdminCount: listResult.activeAdminCount,
    },
    { status: 200, headers: ADMIN_NO_STORE_HEADERS },
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const authResult = await getVerifiedAdmin(["admin"]);
  if (!authResult.ok) {
    return NextResponse.json(
      { ok: false, message: "Acesso administrativo não autorizado." },
      { status: authResult.status, headers: ADMIN_NO_STORE_HEADERS },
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

  const parsed = adminCreateOperatorSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Dados inválidos.";
    return NextResponse.json(
      { ok: false, message: firstIssue },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const { ipHash, userAgent } = extractClientFingerprint(request);
  const result = await createAdminOperator({
    fullName: parsed.data.fullName,
    email: parsed.data.email,
    password: parsed.data.password,
    role: parsed.data.role,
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
    { status: 201, headers: ADMIN_NO_STORE_HEADERS },
  );
}
