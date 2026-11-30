import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  productImageCreateSchema,
  productImagePatchSchema,
} from "@/lib/admin/catalog-schemas";
import { ADMIN_NO_STORE_HEADERS } from "@/lib/admin/security";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";
import {
  addAdminProductImage,
  deleteAdminProductImage,
  patchAdminProductImages,
} from "@/services/admin-products.service";

export const dynamic = "force-dynamic";

const paramsSchema = z.object({ productId: z.string().uuid("ID de produto inválido.") });

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ productId: string }> },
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
      { ok: false, message: "Identificador de produto inválido." },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = productImageCreateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Dados da imagem inválidos.",
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const result = await addAdminProductImage({
    productId: params.data.productId,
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

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ productId: string }> },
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
      { ok: false, message: "Identificador de produto inválido." },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = productImagePatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Ação de imagem inválida.",
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const result = await patchAdminProductImages({
    productId: params.data.productId,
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
    { status: 200, headers: ADMIN_NO_STORE_HEADERS },
  );
}

const deleteImageSchema = z.object({
  imageId: z.string().uuid("ID de imagem inválido."),
});

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ productId: string }> },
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
      { ok: false, message: "Identificador de produto inválido." },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = deleteImageSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: "Informe o identificador da imagem." },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const result = await deleteAdminProductImage({
    productId: params.data.productId,
    imageId: parsed.data.imageId,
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
    { status: 200, headers: ADMIN_NO_STORE_HEADERS },
  );
}
