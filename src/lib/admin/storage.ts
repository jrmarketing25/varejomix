import "server-only";

import crypto from "node:crypto";
import {
  ALLOWED_CATALOG_IMAGE_MIMES,
  buildCatalogMediaUrl,
  CATALOG_MEDIA_BUCKET,
  formatCatalogDbError,
  MAX_CATALOG_IMAGE_BYTES,
  slugifyCatalogValue,
  type AllowedCatalogImageMime,
  type CatalogUploadScope,
} from "@/lib/catalog-media";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const MIME_TO_EXTENSION: Record<AllowedCatalogImageMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

function matchesMagicBytes(bytes: Uint8Array, mime: AllowedCatalogImageMime): boolean {
  if (bytes.length < 12) {
    return false;
  }

  if (mime === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (mime === "image/png") {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  if (mime === "image/webp") {
    const riff = String.fromCharCode(
      bytes[0] ?? 0,
      bytes[1] ?? 0,
      bytes[2] ?? 0,
      bytes[3] ?? 0,
    );
    const webp = String.fromCharCode(
      bytes[8] ?? 0,
      bytes[9] ?? 0,
      bytes[10] ?? 0,
      bytes[11] ?? 0,
    );
    return riff === "RIFF" && webp === "WEBP";
  }

  if (mime === "image/avif") {
    const ftyp = String.fromCharCode(
      bytes[4] ?? 0,
      bytes[5] ?? 0,
      bytes[6] ?? 0,
      bytes[7] ?? 0,
    );
    const brand = String.fromCharCode(
      bytes[8] ?? 0,
      bytes[9] ?? 0,
      bytes[10] ?? 0,
      bytes[11] ?? 0,
    );
    return ftyp === "ftyp" && (brand === "avif" || brand === "avis" || brand === "mif1");
  }

  return false;
}

export type CatalogUploadResult =
  | {
      ok: true;
      storagePath: string;
      publicUrl: string;
      bytes: number;
      mimeType: AllowedCatalogImageMime;
    }
  | {
      ok: false;
      status: number;
      message: string;
      code?: string;
    };

export async function uploadCatalogMediaFile(input: {
  file: File;
  scope: CatalogUploadScope;
  prefixHint?: string | null;
}): Promise<CatalogUploadResult> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return {
      ok: false,
      status: 503,
      message: "Credenciais administrativas do servidor não configuradas.",
      code: "requires_server_credentials",
    };
  }

  const mime = input.file.type as AllowedCatalogImageMime;
  if (!ALLOWED_CATALOG_IMAGE_MIMES.includes(mime)) {
    return {
      ok: false,
      status: 400,
      message: "Formato não suportado. Envie imagens JPEG, PNG, WebP ou AVIF.",
      code: "invalid_mime",
    };
  }

  if (input.file.size <= 0 || input.file.size > MAX_CATALOG_IMAGE_BYTES) {
    return {
      ok: false,
      status: 400,
      message: "Arquivo inválido ou acima do limite máximo de 5 MB.",
      code: "invalid_size",
    };
  }

  const arrayBuffer = await input.file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  if (!matchesMagicBytes(bytes, mime)) {
    return {
      ok: false,
      status: 400,
      message: "O conteúdo do arquivo não corresponde ao formato de imagem declarado.",
      code: "magic_bytes_mismatch",
    };
  }

  const ext = MIME_TO_EXTENSION[mime];
  const safeHint = input.prefixHint ? slugifyCatalogValue(input.prefixHint).slice(0, 48) : "";
  const fileName = `${safeHint ? `${safeHint}-` : ""}${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const storagePath = `${input.scope}/${fileName}`;

  const { error: uploadError } = await adminClient.storage
    .from(CATALOG_MEDIA_BUCKET)
    .upload(storagePath, bytes, {
      contentType: mime,
      cacheControl: "31536000",
      upsert: false,
    });

  if (uploadError) {
    const mapped = formatCatalogDbError(
      { message: uploadError.message },
      "Não foi possível enviar a imagem para o Supabase Storage.",
    );
    return {
      ok: false,
      status: mapped.status,
      message: mapped.message,
      code: mapped.code,
    };
  }

  return {
    ok: true,
    storagePath,
    publicUrl: buildCatalogMediaUrl(storagePath) ?? "",
    bytes: bytes.byteLength,
    mimeType: mime,
  };
}

export async function removeCatalogMediaObjects(paths: string[]): Promise<void> {
  const cleanPaths = paths
    .map((p) => p.trim().replace(/^\/+/, "").replace(/^catalog-media\//, ""))
    .filter(
      (p) =>
        p.length > 0 &&
        !p.includes("..") &&
        !p.startsWith("http") &&
        !p.startsWith("assets/"),
    );

  if (cleanPaths.length === 0) {
    return;
  }

  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return;
  }

  await adminClient.storage.from(CATALOG_MEDIA_BUCKET).remove(cleanPaths).catch(() => undefined);
}
