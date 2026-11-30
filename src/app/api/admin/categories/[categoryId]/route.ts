import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { categoryUpdateSchema } from "@/lib/admin/catalog-schemas";
import { ADMIN_NO_STORE_HEADERS } from "@/lib/admin/security";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";
import {
  archiveOrGuardDeleteCategory,
  updateAdminCategory,
} from "@/services/admin-categories.service";

export const dynamic = "force-dynamic";

const paramsSchema = z.object({ categoryId: z.string().uuid("ID de categoria inválido.") });

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ categoryId: string }> },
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
      { ok: false, message: "Identificador de categoria inválido." },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = categoryUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Alterações de categoria inválidas.",
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const result = await updateAdminCategory({
    categoryId: params.data.categoryId,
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
    { ok: true, category: result.category },
    { status: 200, headers: ADMIN_NO_STORE_HEADERS },
  );
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ categoryId: string }> },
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
      { ok: false, message: "Identificador de categoria inválido." },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const result = await archiveOrGuardDeleteCategory({
    categoryId: params.data.categoryId,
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
