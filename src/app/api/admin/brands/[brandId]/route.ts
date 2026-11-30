import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { brandUpdateSchema } from "@/lib/admin/catalog-schemas";
import { ADMIN_NO_STORE_HEADERS } from "@/lib/admin/security";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";
import {
  archiveOrGuardDeleteBrand,
  updateAdminBrand,
} from "@/services/admin-brands.service";

export const dynamic = "force-dynamic";

const paramsSchema = z.object({ brandId: z.string().uuid("ID de marca inválido.") });

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ brandId: string }> },
): Promise<NextResponse> {
  const authResult = await getVerifiedAdmin(["admin", "catalog"]);
  if (!authResult.ok) {
    return NextResponse.json(
      { ok: false, message: "Acesso administrativo não autorizado." },
      { status: authResult.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const params = paramsSchema.safeParse(await context.params);
  if (!params.success) {
    return NextResponse.json(
      { ok: false, message: "Identificador de marca inválido." },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = brandUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Alterações de marca inválidas.",
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const result = await updateAdminBrand({
    brandId: params.data.brandId,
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
    { status: 200, headers: ADMIN_NO_STORE_HEADERS },
  );
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ brandId: string }> },
): Promise<NextResponse> {
  const authResult = await getVerifiedAdmin(["admin", "catalog"]);
  if (!authResult.ok) {
    return NextResponse.json(
      { ok: false, message: "Acesso administrativo não autorizado." },
      { status: authResult.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const params = paramsSchema.safeParse(await context.params);
  if (!params.success) {
    return NextResponse.json(
      { ok: false, message: "Identificador de marca inválido." },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const result = await archiveOrGuardDeleteBrand({
    brandId: params.data.brandId,
    actor: authResult.admin,
    request,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, message: result.message },
      { status: result.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  return NextResponse.json({ ok: true, archived: result.archived }, { status: 200, headers: ADMIN_NO_STORE_HEADERS });
}
