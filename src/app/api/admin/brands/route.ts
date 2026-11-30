import { NextResponse, type NextRequest } from "next/server";
import { brandPayloadSchema } from "@/lib/admin/catalog-schemas";
import { ADMIN_NO_STORE_HEADERS } from "@/lib/admin/security";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";
import { createAdminBrand, listAdminBrands } from "@/services/admin-brands.service";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const authResult = await getVerifiedAdmin(["admin", "catalog"]);
  if (!authResult.ok) {
    return NextResponse.json(
      { ok: false, message: "Acesso administrativo não autorizado." },
      { status: authResult.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const result = await listAdminBrands();
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, message: result.message },
      { status: result.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      brands: result.brands,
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
  const parsed = brandPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Dados da marca inválidos.",
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const result = await createAdminBrand({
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
    { ok: true, brand: result.brand },
    { status: 201, headers: ADMIN_NO_STORE_HEADERS },
  );
}
