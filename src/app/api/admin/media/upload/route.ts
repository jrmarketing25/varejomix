import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { recordAdminActionAudit } from "@/lib/admin/audit";
import { mediaUploadScopeSchema } from "@/lib/admin/catalog-schemas";
import { ADMIN_NO_STORE_HEADERS } from "@/lib/admin/security";
import {
  removeCatalogMediaObjects,
  uploadCatalogMediaFile,
} from "@/lib/admin/storage";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const authResult = await getVerifiedAdmin(["admin", "catalog"]);
  if (!authResult.ok) {
    return NextResponse.json(
      { ok: false, message: "Acesso administrativo não autorizado." },
      { status: authResult.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Envie um formulário multipart/form-data válido." },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const rawScope = formData.get("scope");
  const scopeParsed = mediaUploadScopeSchema.safeParse(rawScope);
  if (!scopeParsed.success) {
    return NextResponse.json(
      { ok: false, message: "Escopo de mídia inválido. Use categories, brands ou products." },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return NextResponse.json(
      { ok: false, message: "Selecione um arquivo de imagem válido." },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const prefixHint = formData.get("prefixHint");
  const uploadResult = await uploadCatalogMediaFile({
    file: fileEntry,
    scope: scopeParsed.data,
    prefixHint: typeof prefixHint === "string" ? prefixHint : null,
  });

  if (!uploadResult.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: uploadResult.code,
        message: uploadResult.message,
      },
      { status: uploadResult.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  await recordAdminActionAudit({
    actor: authResult.admin,
    action: "catalog.media_uploaded",
    entityType: "storage_object",
    entityId: uploadResult.storagePath,
    request,
    metadata: {
      scope: scopeParsed.data,
      mimeType: uploadResult.mimeType,
      bytes: uploadResult.bytes,
    },
  });

  return NextResponse.json(
    {
      ok: true,
      storagePath: uploadResult.storagePath,
      publicUrl: uploadResult.publicUrl,
      bytes: uploadResult.bytes,
      mimeType: uploadResult.mimeType,
    },
    { status: 201, headers: ADMIN_NO_STORE_HEADERS },
  );
}

const deleteMediaBodySchema = z.object({
  storagePath: z.string().trim().min(3).max(400),
});

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const authResult = await getVerifiedAdmin(["admin", "catalog"]);
  if (!authResult.ok) {
    return NextResponse.json(
      { ok: false, message: "Acesso administrativo não autorizado." },
      { status: authResult.status, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = deleteMediaBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: "Informe o caminho da mídia a ser removida." },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS },
    );
  }

  await removeCatalogMediaObjects([parsed.data.storagePath]);

  await recordAdminActionAudit({
    actor: authResult.admin,
    action: "catalog.media_removed",
    entityType: "storage_object",
    entityId: parsed.data.storagePath,
    request,
  });

  return NextResponse.json({ ok: true }, { status: 200, headers: ADMIN_NO_STORE_HEADERS });
}
