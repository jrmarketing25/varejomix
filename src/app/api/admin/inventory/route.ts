import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_NO_STORE_HEADERS } from "@/lib/admin/security";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";
import { getAdminInventoryOverview } from "@/services/admin-inventory.service";
import type { StockMovementType } from "@/types/catalog";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const authResult = await getVerifiedAdmin(["admin", "expedition"]);
  if (!authResult.ok) {
    return NextResponse.json(
      { ok: false, message: "Acesso administrativo não autorizado." },
      { status: authResult.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const sp = request.nextUrl.searchParams;
  const rawState = sp.get("stockState") ?? "all";
  const rawMovement = sp.get("movementType") ?? "all";

  const result = await getAdminInventoryOverview({
    q: sp.get("q") ?? undefined,
    locationId: sp.get("locationId") || undefined,
    stockState: (["all", "in_stock", "low_stock", "out_of_stock"].includes(rawState)
      ? rawState
      : "all") as "all" | "in_stock" | "low_stock" | "out_of_stock",
    movementType: ([
      "all",
      "entry",
      "adjustment",
      "reservation_commit",
      "late_payment_commit",
      "return_restock",
      "loss",
    ].includes(
      rawMovement,
    )
      ? rawMovement
      : "all") as "all" | StockMovementType,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, message: result.message },
      { status: result.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    { ok: true, ...result.data },
    { status: 200, headers: ADMIN_NO_STORE_HEADERS },
  );
}
