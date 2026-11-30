import { NextResponse, type NextRequest } from "next/server";
import { productCreateSchema } from "@/lib/admin/catalog-schemas";
import { ADMIN_NO_STORE_HEADERS } from "@/lib/admin/security";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";
import {
  createAdminProduct,
  listAdminProducts,
} from "@/services/admin-products.service";
import type { ProductStatus } from "@/types/catalog";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const authResult = await getVerifiedAdmin(["admin", "catalog"]);
  if (!authResult.ok) {
    return NextResponse.json(
      { ok: false, message: "Acesso administrativo não autorizado." },
      { status: authResult.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const sp = request.nextUrl.searchParams;
  const rawStatus = sp.get("status") ?? "all";
  const rawFlag = sp.get("flag") ?? "all";
  const rawStock = sp.get("stock") ?? "all";
  const page = Number.parseInt(sp.get("page") ?? "1", 10);
  const pageSize = Number.parseInt(sp.get("pageSize") ?? "20", 10);

  const result = await listAdminProducts({
    q: sp.get("q") ?? undefined,
    categoryId: sp.get("categoryId") || undefined,
    brandId: sp.get("brandId") || undefined,
    status: (["all", "draft", "published", "archived"].includes(rawStatus)
      ? rawStatus
      : "all") as "all" | ProductStatus,
    flag: (["all", "best_seller", "daily_deal"].includes(rawFlag)
      ? rawFlag
      : "all") as "all" | "best_seller" | "daily_deal",
    stock: (["all", "in_stock", "low_stock", "out_of_stock"].includes(rawStock)
      ? rawStock
      : "all") as "all" | "in_stock" | "low_stock" | "out_of_stock",
    page: Number.isNaN(page) ? 1 : page,
    pageSize: Number.isNaN(pageSize) ? 20 : pageSize,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, message: result.message },
      { status: result.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      products: result.products,
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
      totalPages: result.totalPages,
      migration0008Pending: result.migration0008Pending,
    },
    { status: 200, headers: ADMIN_NO_STORE_HEADERS },
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const authResult = await getVerifiedAdmin(["admin", "catalog"]);
  if (!authResult.ok) {
    return NextResponse.json(
      { ok: false, message: "Acesso administrativo não autorizado." },
      { status: authResult.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = productCreateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Dados do produto inválidos.",
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const result = await createAdminProduct({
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
    { ok: true, product: result.product },
    { status: 201, headers: ADMIN_NO_STORE_HEADERS },
  );
}
