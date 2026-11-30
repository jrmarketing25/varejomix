import { z } from "zod";
import { CATALOG_UPLOAD_SCOPES } from "@/lib/catalog-media";

export const CATALOG_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const CATALOG_SKU_REGEX = /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/;
export const CATALOG_GTIN_REGEX = /^[0-9]{8,14}$/;
export const INVENTORY_LOCATION_CODE_REGEX = /^[A-Z0-9_-]{2,32}$/;

const optionalTrimmedText = (maxLen: number) =>
  z
    .union([z.string(), z.null(), z.undefined()])
    .transform((value) => {
      if (typeof value !== "string") return null;
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    })
    .refine((value) => value === null || value.length <= maxLen, {
      message: `O texto excede o limite máximo de ${maxLen} caracteres.`,
    });

const optionalHttpUrlSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  })
  .refine(
    (value) => {
      if (value === null) return true;
      if (value.startsWith("/")) return true;
      try {
        const parsed = new URL(value);
        return parsed.protocol === "https:" || parsed.protocol === "http:";
      } catch {
        return false;
      }
    },
    { message: "Informe uma URL válida iniciando com https:// ou caminho relativo." },
  );

const optionalUuidSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  })
  .refine((value) => value === null || z.string().uuid().safeParse(value).success, {
    message: "Identificador UUID inválido.",
  });

export const variantAttributesSchema = z
  .record(z.string(), z.string())
  .default({})
  .transform((attrs) => {
    const normalizedEntries = Object.entries(attrs)
      .map(([key, val]) => [key.trim(), val.trim()] as const)
      .filter(([key, val]) => key.length > 0 && val.length > 0)
      .sort(([a], [b]) => a.localeCompare(b));
    return Object.fromEntries(normalizedEntries);
  });

export const categoryPayloadSchema = z.object({
  parentId: optionalUuidSchema,
  name: z
    .string()
    .trim()
    .min(2, "O nome da categoria deve ter pelo menos 2 caracteres.")
    .max(120, "O nome da categoria deve ter no máximo 120 caracteres."),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "O slug deve ter pelo menos 2 caracteres.")
    .max(140, "O slug deve ter no máximo 140 caracteres.")
    .regex(CATALOG_SLUG_REGEX, "Slug inválido: use apenas letras minúsculas, números e hífens."),
  description: optionalTrimmedText(1000),
  imagePath: optionalTrimmedText(400),
  iconName: optionalTrimmedText(60),
  isActive: z.boolean().default(true),
  sortOrder: z
    .number()
    .int("A ordem deve ser um número inteiro.")
    .min(0, "A ordem não pode ser negativa.")
    .max(99999, "Ordem máxima excedida.")
    .default(0),
  seoTitle: optionalTrimmedText(120),
  seoDescription: optionalTrimmedText(320),
});

export const categoryUpdateSchema = categoryPayloadSchema.partial().extend({
  archiveAction: z.enum(["archive", "restore"]).optional(),
});

export const brandPayloadSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "O nome da marca deve ter pelo menos 2 caracteres.")
    .max(120, "O nome da marca deve ter no máximo 120 caracteres."),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "O slug deve ter pelo menos 2 caracteres.")
    .max(140, "O slug deve ter no máximo 140 caracteres.")
    .regex(CATALOG_SLUG_REGEX, "Slug inválido: use apenas letras minúsculas, números e hífens."),
  description: optionalTrimmedText(1000),
  logoPath: optionalTrimmedText(400),
  websiteUrl: optionalHttpUrlSchema,
  isActive: z.boolean().default(true),
  seoTitle: optionalTrimmedText(120),
  seoDescription: optionalTrimmedText(320),
});

export const brandUpdateSchema = brandPayloadSchema.partial().extend({
  archiveAction: z.enum(["archive", "restore"]).optional(),
});

export const productVariantBaseSchema = z
  .object({
    sku: z
      .string()
      .trim()
      .min(2, "O SKU deve ter pelo menos 2 caracteres.")
      .max(64, "O SKU deve ter no máximo 64 caracteres.")
      .regex(CATALOG_SKU_REGEX, "SKU inválido: use apenas letras, números, ponto, hífen ou underscore."),
    gtin: z
      .union([z.string(), z.null(), z.undefined()])
      .transform((value) => {
        if (typeof value !== "string") return null;
        const trimmed = value.trim();
        return trimmed.length > 0 ? trimmed : null;
      })
      .refine((value) => value === null || CATALOG_GTIN_REGEX.test(value), {
        message: "GTIN/EAN inválido: informe entre 8 e 14 dígitos numéricos.",
      }),
    title: z
      .string()
      .trim()
      .min(1, "Informe o título da variante (ex: Padrão, 128GB Preto).")
      .max(160, "O título da variante deve ter no máximo 160 caracteres."),
    attributes: variantAttributesSchema,
    priceCents: z
      .number()
      .int("O preço deve estar em centavos inteiros.")
      .positive("O preço de venda deve ser maior que zero.")
      .max(999_999_999, "Preço máximo excedido."),
    promoPriceCents: z
      .number()
      .int("O preço promocional deve estar em centavos inteiros.")
      .positive("O preço promocional deve ser maior que zero.")
      .nullable()
      .optional(),
    costCents: z
      .number()
      .int("O custo deve estar em centavos inteiros.")
      .min(0, "O custo não pode ser negativo.")
      .nullable()
      .optional(),
    weightGrams: z
      .number()
      .int("O peso em gramas deve ser inteiro.")
      .positive("Peso em gramas obrigatório (> 0) para cálculo logístico.")
      .max(1_000_000, "Peso máximo excedido."),
    heightCm: z.number().positive("Altura (cm) deve ser maior que zero.").max(500),
    widthCm: z.number().positive("Largura (cm) deve ser maior que zero.").max(500),
    lengthCm: z.number().positive("Comprimento (cm) deve ser maior que zero.").max(500),
    isActive: z.boolean().default(true),
  })
  .refine(
    (data) =>
      data.promoPriceCents === null ||
      data.promoPriceCents === undefined ||
      data.promoPriceCents <= data.priceCents,
    {
      path: ["promoPriceCents"],
      message: "O preço promocional não pode ser maior que o preço regular.",
    },
  );

export const productVariantUpdateSchema = z
  .object({
    variantId: z.string().uuid("ID de variante inválido."),
    sku: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .regex(CATALOG_SKU_REGEX, "SKU inválido.")
      .optional(),
    gtin: z
      .union([z.string(), z.null(), z.undefined()])
      .transform((value) => {
        if (typeof value !== "string") return undefined;
        const trimmed = value.trim();
        return trimmed.length > 0 ? trimmed : null;
      })
      .refine((value) => value === undefined || value === null || CATALOG_GTIN_REGEX.test(value), {
        message: "GTIN/EAN inválido.",
      }),
    title: z.string().trim().min(1).max(160).optional(),
    attributes: variantAttributesSchema.optional(),
    priceCents: z.number().int().positive().max(999_999_999).optional(),
    promoPriceCents: z.number().int().positive().nullable().optional(),
    costCents: z.number().int().min(0).nullable().optional(),
    weightGrams: z.number().int().positive().max(1_000_000).optional(),
    heightCm: z.number().positive().max(500).optional(),
    widthCm: z.number().positive().max(500).optional(),
    lengthCm: z.number().positive().max(500).optional(),
    isActive: z.boolean().optional(),
    archiveAction: z.enum(["archive", "restore"]).optional(),
  })
  .refine(
    (data) =>
      data.promoPriceCents === null ||
      data.promoPriceCents === undefined ||
      data.priceCents === undefined ||
      data.promoPriceCents <= data.priceCents,
    {
      path: ["promoPriceCents"],
      message: "O preço promocional não pode superar o preço regular.",
    },
  );

const optionalIsoDateSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? "__INVALID__" : parsed.toISOString();
  })
  .refine((value) => value !== "__INVALID__", {
    message: "Data/hora inválida.",
  });

export const productCreateSchema = z.object({
  categoryId: z.string().uuid("Selecione uma categoria válida."),
  brandId: optionalUuidSchema,
  name: z
    .string()
    .trim()
    .min(2, "O nome do produto deve ter pelo menos 2 caracteres.")
    .max(200, "O nome do produto deve ter no máximo 200 caracteres."),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "O slug deve ter pelo menos 2 caracteres.")
    .max(200, "O slug deve ter no máximo 200 caracteres.")
    .regex(CATALOG_SLUG_REGEX, "Slug inválido: use apenas letras minúsculas, números e hífens."),
  shortDescription: optionalTrimmedText(500),
  description: optionalTrimmedText(20000),
  status: z.enum(["draft", "published", "archived"]).default("draft"),
  isBestSeller: z.boolean().default(false),
  isDailyDeal: z.boolean().default(false),
  dailyDealEndsAt: optionalIsoDateSchema,
  tags: z
    .array(z.string().trim().min(1).max(40))
    .max(20, "Máximo de 20 tags por produto.")
    .default([])
    .transform((tags) => Array.from(new Set(tags))),
  seoTitle: optionalTrimmedText(120),
  seoDescription: optionalTrimmedText(320),
  canonicalUrl: optionalHttpUrlSchema,
  initialVariant: productVariantBaseSchema,
});

export const productUpdateSchema = z.object({
  expectedVersion: z.number().int().positive("Versão de controle otimista obrigatória."),
  categoryId: z.string().uuid("Categoria inválida.").optional(),
  brandId: optionalUuidSchema.optional(),
  name: z.string().trim().min(2).max(200).optional(),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(200)
    .regex(CATALOG_SLUG_REGEX, "Slug inválido.")
    .optional(),
  shortDescription: optionalTrimmedText(500).optional(),
  description: optionalTrimmedText(20000).optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  isBestSeller: z.boolean().optional(),
  isDailyDeal: z.boolean().optional(),
  dailyDealEndsAt: optionalIsoDateSchema.optional(),
  tags: z
    .array(z.string().trim().min(1).max(40))
    .max(20)
    .transform((tags) => Array.from(new Set(tags)))
    .optional(),
  seoTitle: optionalTrimmedText(120).optional(),
  seoDescription: optionalTrimmedText(320).optional(),
  canonicalUrl: optionalHttpUrlSchema.optional(),
});

export const productBulkActionSchema = z.object({
  ids: z
    .array(z.string().uuid("ID de produto inválido."))
    .min(1, "Selecione pelo menos um produto.")
    .max(100, "Máximo de 100 produtos por ação em lote."),
  action: z.enum(["publish", "draft", "archive", "restore"]),
});

export const productImageCreateSchema = z.object({
  storagePath: z.string().trim().min(3).max(400),
  altText: z
    .string()
    .trim()
    .min(1, "Informe o texto alternativo (alt) da imagem.")
    .max(240, "Texto alternativo muito longo."),
  variantId: optionalUuidSchema,
  isPrimary: z.boolean().default(false),
});

export const productImagePatchSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set_primary"),
    imageId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("update_meta"),
    imageId: z.string().uuid(),
    altText: z.string().trim().min(1).max(240),
    variantId: optionalUuidSchema,
  }),
  z.object({
    action: z.literal("reorder"),
    orderedIds: z.array(z.string().uuid()).min(1).max(40),
  }),
]);

export const inventoryLocationCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, "O código deve ter entre 2 e 32 caracteres.")
    .max(32)
    .regex(INVENTORY_LOCATION_CODE_REGEX, "Código inválido: use letras maiúsculas, números, _ ou -."),
  name: z
    .string()
    .trim()
    .min(2, "Informe o nome do depósito.")
    .max(120, "Nome do depósito muito longo."),
  postalCode: z
    .string()
    .transform((value) => value.replace(/\D/g, ""))
    .refine((value) => /^[0-9]{8}$/.test(value), {
      message: "Informe um CEP válido com 8 dígitos.",
    }),
  isDefault: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const stockEntrySchema = z.object({
  variantId: z.string().uuid("Selecione um SKU válido."),
  locationId: z.string().uuid("Selecione um depósito válido."),
  quantity: z
    .number()
    .int("Quantidade deve ser um número inteiro.")
    .positive("A entrada deve ser maior que zero.")
    .max(1_000_000, "Quantidade excede o limite por movimentação."),
  referenceType: z
    .string()
    .trim()
    .min(2, "Informe o tipo de referência.")
    .max(50)
    .default("purchase_order"),
  referenceId: optionalTrimmedText(120),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, "Chave de idempotência deve ter pelo menos 8 caracteres.")
    .max(120),
  reason: z
    .string()
    .trim()
    .min(3, "Informe o motivo da entrada (mínimo 3 caracteres).")
    .max(300),
});

export const stockAdjustmentSchema = z.object({
  variantId: z.string().uuid("Selecione um SKU válido."),
  locationId: z.string().uuid("Selecione um depósito válido."),
  quantityDelta: z
    .number()
    .int("O ajuste deve ser um número inteiro.")
    .refine((value) => value !== 0, "O delta de ajuste não pode ser zero.")
    .refine((value) => Math.abs(value) <= 1_000_000, "Delta excede o limite por operação."),
  referenceType: z
    .string()
    .trim()
    .min(2, "Informe o tipo de referência.")
    .max(50)
    .default("inventory_audit"),
  referenceId: optionalTrimmedText(120),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, "Chave de idempotência deve ter pelo menos 8 caracteres.")
    .max(120),
  reason: z
    .string()
    .trim()
    .min(5, "Justificativa detalhada obrigatória (mínimo 5 caracteres).")
    .max(400),
});

export const mediaUploadScopeSchema = z.enum(CATALOG_UPLOAD_SCOPES);
