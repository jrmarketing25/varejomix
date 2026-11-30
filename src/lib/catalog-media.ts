export const CATALOG_MEDIA_BUCKET = "catalog-media";
export const MAX_CATALOG_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_CATALOG_IMAGE_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;

export type AllowedCatalogImageMime = (typeof ALLOWED_CATALOG_IMAGE_MIMES)[number];

export const CATALOG_UPLOAD_SCOPES = ["categories", "brands", "products"] as const;
export type CatalogUploadScope = (typeof CATALOG_UPLOAD_SCOPES)[number];

/**
 * Resolve o endereço público de exibição para mídias do bucket `catalog-media`
 * ou assets locais estáticos autorizados. Nunca aceita URLs arbitrárias.
 */
export function buildCatalogMediaUrl(storagePath: string | null | undefined): string | null {
  if (!storagePath) {
    return null;
  }

  const trimmed = storagePath.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith("/assets/")) {
    return trimmed;
  }

  const supabaseBase = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    if (!supabaseBase) {
      return null;
    }
    try {
      const targetUrl = new URL(trimmed);
      const baseUrl = new URL(supabaseBase);
      if (
        targetUrl.origin === baseUrl.origin &&
        targetUrl.pathname.startsWith(`/storage/v1/object/public/${CATALOG_MEDIA_BUCKET}/`)
      ) {
        return trimmed;
      }
      return null;
    } catch {
      return null;
    }
  }

  const normalizedPath = trimmed.replace(/^\/+/, "").replace(/^catalog-media\//, "");
  if (!normalizedPath || normalizedPath.includes("..")) {
    return null;
  }

  if (!supabaseBase) {
    return null;
  }

  const encodedPath = normalizedPath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  return `${supabaseBase}/storage/v1/object/public/${CATALOG_MEDIA_BUCKET}/${encodedPath}`;
}

/**
 * Gera slug URL-safe compatível com o CHECK `^[a-z0-9]+(?:-[a-z0-9]+)*$`.
 */
export function slugifyCatalogValue(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

/**
 * Converte valor monetário em reais (ex: "1.299,90", "99.90", "150") para centavos inteiros.
 */
export function parseBrlReaisToCents(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) {
    return null;
  }

  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0) {
      return null;
    }
    return Math.round(raw * 100);
  }

  const cleaned = raw
    .trim()
    .replace(/^R\$\s*/i, "")
    .replace(/\s+/g, "");

  if (!cleaned) {
    return null;
  }

  let normalized = cleaned;
  if (cleaned.includes(",")) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else if ((cleaned.match(/\./g) ?? []).length > 1) {
    normalized = cleaned.replace(/\./g, "");
  } else if (cleaned.includes(".")) {
    const [, decPart = ""] = cleaned.split(".");
    if (decPart.length === 3) {
      normalized = cleaned.replace(/\./g, "");
    }
  }

  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const numeric = Number(normalized);
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 99_999_999.99) {
    return null;
  }

  return Math.round(numeric * 100);
}

/**
 * Formata centavos inteiros para edição em input BRL sem símbolo ("129,90").
 */
export function formatCentsForInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) {
    return "";
  }
  return (cents / 100).toFixed(2).replace(".", ",");
}

/**
 * Traduz erros de banco/PostgREST/Storage sem expor stack trace ou SQL cru ao navegador.
 */
export function formatCatalogDbError(
  error: { code?: string; message?: string; details?: string } | null | undefined,
  fallbackMessage: string,
): { status: number; message: string; code?: string } {
  const code = error?.code ?? "";
  const msg = `${error?.message ?? ""} ${error?.details ?? ""}`.toLowerCase();

  if (code === "23505") {
    if (msg.includes("slug")) {
      return { status: 409, message: "Já existe um registro utilizando este slug.", code: "duplicate_slug" };
    }
    if (msg.includes("sku")) {
      return { status: 409, message: "Já existe uma variante utilizando este SKU.", code: "duplicate_sku" };
    }
    if (msg.includes("gtin")) {
      return { status: 409, message: "Já existe uma variante utilizando este código GTIN/EAN.", code: "duplicate_gtin" };
    }
    if (msg.includes("uq_product_variants_product_attributes")) {
      return {
        status: 409,
        message: "Já existe uma variante ativa com essa mesma combinação de atributos neste produto.",
        code: "duplicate_attributes",
      };
    }
    if (msg.includes("inventory_locations") || msg.includes("code")) {
      return { status: 409, message: "Já existe um depósito cadastrado com este código.", code: "duplicate_code" };
    }
    return { status: 409, message: "Registro duplicado encontrado.", code: "duplicate" };
  }

  if (code === "23503") {
    return {
      status: 409,
      message: "Não é possível concluir a operação porque existem vínculos ativos relacionados.",
      code: "foreign_key_violation",
    };
  }

  if (
    code === "42703" ||
    code === "42883" ||
    code === "PGRST202" ||
    code === "PGRST204" ||
    msg.includes("bucket not found")
  ) {
    return {
      status: 503,
      message:
        "Recurso de catálogo ou estoque depende da aplicação pendente da Migration 0008 (bucket catalog-media / RPCs) no banco remoto.",
      code: "migration_0008_required",
    };
  }

  if (msg.includes("hierarquia circular") || msg.includes("pai de si mesma")) {
    return { status: 400, message: "Hierarquia circular detectada na árvore de categorias.", code: "category_cycle" };
  }

  if (msg.includes("saldo insuficiente") || msg.includes("físico não pode ficar negativo")) {
    return { status: 400, message: "O ajuste deixaria o saldo disponível ou físico negativo.", code: "insufficient_stock" };
  }

  return { status: 500, message: fallbackMessage, code: code || undefined };
}
