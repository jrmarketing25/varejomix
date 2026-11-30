import { NextResponse, type NextRequest } from "next/server";
import { stockEntrySchema } from "@/lib/admin/catalog-schemas";
import { ADMIN_NO_STORE_HEADERS } from "@/lib/admin/security";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";
import { registerAdminStockEntry } from "@/services/admin-inventory.service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const authResult = await getVerifiedAdmin(["admin", "expedition"]);
  if (!authResult.ok) {
    return NextResponse.json(
      { ok: false, message: "Acesso administrativo não autorizado para entrada de estoque." },
      { status: authResult.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = stockEntrySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Dados da entrada de estoque inválidos.",
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const result = await registerAdminStockEntry({
    data: parsed.data,
    actor: authResult.admin,
    request,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, message: result.message },
      { status: result.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    { ok: true, movement: result.result },
    { status: 201, headers: ADMIN_NO_STORE_HEADERS },
  );
}
