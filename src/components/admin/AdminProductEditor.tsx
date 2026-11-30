"use client";

import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  Layers,
  Plus,
  Save,
  Star,
  Trash2,
  UploadCloud,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import {
  formatCentsForInput,
  parseBrlReaisToCents,
  slugifyCatalogValue,
} from "@/lib/catalog-media";
import { formatBrlFromCents } from "@/lib/format";
import type { AdminBrandRecord } from "@/services/admin-brands.service";
import type { AdminCategoryRecord } from "@/services/admin-categories.service";
import type {
  AdminProductDetailRecord,
  AdminProductVariantRecord,
} from "@/services/admin-products.service";
import type { ProductStatus } from "@/types/catalog";

interface AdminProductEditorProps {
  mode: "create" | "edit";
  product: AdminProductDetailRecord | null;
  categories: AdminCategoryRecord[];
  brands: AdminBrandRecord[];
  migration0008Pending: boolean;
}

interface AttributePair {
  key: string;
  value: string;
}

interface VariantDraftState {
  editingVariantId: string | null;
  sku: string;
  gtin: string;
  title: string;
  attributes: AttributePair[];
  priceReais: string;
  promoPriceReais: string;
  costReais: string;
  weightGrams: string;
  heightCm: string;
  widthCm: string;
  lengthCm: string;
  isActive: boolean;
}

const EMPTY_VARIANT_DRAFT: VariantDraftState = {
  editingVariantId: null,
  sku: "",
  gtin: "",
  title: "Padrão",
  attributes: [{ key: "", value: "" }],
  priceReais: "",
  promoPriceReais: "",
  costReais: "",
  weightGrams: "500",
  heightCm: "10",
  widthCm: "15",
  lengthCm: "20",
  isActive: true,
};

function toLocalDatetimeValue(isoString: string | null): string {
  if (!isoString) return "";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

function pairsToRecord(pairs: AttributePair[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const pair of pairs) {
    const k = pair.key.trim();
    const v = pair.value.trim();
    if (k && v) {
      out[k] = v;
    }
  }
  return out;
}

function recordToPairs(record: Record<string, string>): AttributePair[] {
  const entries = Object.entries(record);
  if (entries.length === 0) return [{ key: "", value: "" }];
  return entries.map(([key, value]) => ({ key, value }));
}

export function AdminProductEditor({
  mode,
  product,
  categories,
  brands,
  migration0008Pending,
}: AdminProductEditorProps) {
  const router = useRouter();
  const [currentVersion, setCurrentVersion] = useState(product?.version ?? 1);
  const [slugLocked, setSlugLocked] = useState(mode === "edit");
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [isSavingVariant, setIsSavingVariant] = useState(false);
  const [isUploadingGallery, setIsUploadingGallery] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [busyImageId, setBusyImageId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const activeCategories = categories.filter((c) => !c.archivedAt);
  const activeBrands = brands.filter((b) => !b.archivedAt);

  // Dados gerais + SEO + Vitrine
  const [name, setName] = useState(product?.name ?? "");
  const [slug, setSlug] = useState(product?.slug ?? "");
  const [categoryId, setCategoryId] = useState(
    product?.categoryId ?? activeCategories[0]?.id ?? "",
  );
  const [brandId, setBrandId] = useState(product?.brandId ?? "");
  const [shortDescription, setShortDescription] = useState(product?.shortDescription ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [status, setStatus] = useState<ProductStatus>(product?.status ?? "draft");
  const [isBestSeller, setIsBestSeller] = useState(product?.isBestSeller ?? false);
  const [isDailyDeal, setIsDailyDeal] = useState(product?.isDailyDeal ?? false);
  const [dailyDealEndsAt, setDailyDealEndsAt] = useState(
    toLocalDatetimeValue(product?.dailyDealEndsAt ?? null),
  );
  const [tagsInput, setTagsInput] = useState((product?.tags ?? []).join(", "));
  const [seoTitle, setSeoTitle] = useState(product?.seoTitle ?? "");
  const [seoDescription, setSeoDescription] = useState(product?.seoDescription ?? "");
  const [canonicalUrl, setCanonicalUrl] = useState(product?.canonicalUrl ?? "");

  useEffect(() => {
    if (product?.version) {
      setCurrentVersion(product.version);
    }
  }, [product?.version]);

  // Variante inicial (no modo create) ou form de variante (no modo edit)
  const [variantDraft, setVariantDraft] = useState<VariantDraftState>(EMPTY_VARIANT_DRAFT);
  const [showVariantForm, setShowVariantForm] = useState(mode === "create");

  // Alt editing map for gallery
  const [altEdits, setAltEdits] = useState<Record<string, string>>({});

  function buildVariantPayload(draft: VariantDraftState) {
    const priceCents = parseBrlReaisToCents(draft.priceReais);
    const promoPriceCents = draft.promoPriceReais.trim()
      ? parseBrlReaisToCents(draft.promoPriceReais)
      : null;
    const costCents = draft.costReais.trim()
      ? parseBrlReaisToCents(draft.costReais)
      : null;

    if (priceCents === null || priceCents <= 0) {
      throw new Error("Informe um preço de venda válido em reais (maior que R$ 0,00).");
    }
    if (draft.promoPriceReais.trim() && (promoPriceCents === null || promoPriceCents <= 0)) {
      throw new Error("Preço promocional inválido.");
    }
    if (promoPriceCents !== null && promoPriceCents > priceCents) {
      throw new Error("O preço promocional não pode ser maior que o preço regular.");
    }
    if (draft.costReais.trim() && (costCents === null || costCents < 0)) {
      throw new Error("Valor de custo inválido.");
    }

    const weightGrams = Number.parseInt(draft.weightGrams, 10);
    const heightCm = Number.parseFloat(draft.heightCm.replace(",", "."));
    const widthCm = Number.parseFloat(draft.widthCm.replace(",", "."));
    const lengthCm = Number.parseFloat(draft.lengthCm.replace(",", "."));

    if (!Number.isInteger(weightGrams) || weightGrams <= 0) {
      throw new Error("Peso em gramas deve ser inteiro maior que zero.");
    }
    if ([heightCm, widthCm, lengthCm].some((n) => !Number.isFinite(n) || n <= 0)) {
      throw new Error("Altura, largura e comprimento (cm) devem ser maiores que zero.");
    }

    return {
      sku: draft.sku.trim(),
      gtin: draft.gtin.trim() || null,
      title: draft.title.trim() || "Padrão",
      attributes: pairsToRecord(draft.attributes),
      priceCents,
      promoPriceCents,
      costCents,
      weightGrams,
      heightCm,
      widthCm,
      lengthCm,
      isActive: draft.isActive,
    };
  }

  function parseTagsList(): string[] {
    return tagsInput
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0)
      .slice(0, 20);
  }

  async function handleSaveProduct(event?: FormEvent, statusOverride?: ProductStatus) {
    event?.preventDefault();
    setFeedback(null);
    setIsSavingProduct(true);

    const targetStatus = statusOverride ?? status;
    const normalizedSlug = (slug || slugifyCatalogValue(name)).trim().toLowerCase();
    const dealIso =
      isDailyDeal && dailyDealEndsAt.trim()
        ? new Date(dailyDealEndsAt).toISOString()
        : null;

    try {
      if (mode === "create") {
        const initialVariant = buildVariantPayload(variantDraft);
        const response = await fetch("/api/admin/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({
            categoryId,
            brandId: brandId || null,
            name: name.trim(),
            slug: normalizedSlug,
            shortDescription: shortDescription.trim() || null,
            description: description.trim() || null,
            status: targetStatus,
            isBestSeller,
            isDailyDeal,
            dailyDealEndsAt: dealIso,
            tags: parseTagsList(),
            seoTitle: seoTitle.trim() || null,
            seoDescription: seoDescription.trim() || null,
            canonicalUrl: canonicalUrl.trim() || null,
            initialVariant,
          }),
        });

        const payload = (await response.json().catch(() => null)) as {
          ok?: boolean;
          product?: AdminProductDetailRecord;
          message?: string;
        } | null;

        if (!response.ok || !payload?.ok || !payload.product) {
          setFeedback({
            type: "error",
            message: payload?.message ?? "Não foi possível cadastrar o produto.",
          });
          return;
        }

        router.push(`/admin/produtos/${payload.product.id}/editar`);
        router.refresh();
        return;
      }

      if (!product) return;
      const response = await fetch(`/api/admin/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          expectedVersion: currentVersion,
          categoryId,
          brandId: brandId || null,
          name: name.trim(),
          slug: normalizedSlug,
          shortDescription: shortDescription.trim() || null,
          description: description.trim() || null,
          status: targetStatus,
          isBestSeller,
          isDailyDeal,
          dailyDealEndsAt: dealIso,
          tags: parseTagsList(),
          seoTitle: seoTitle.trim() || null,
          seoDescription: seoDescription.trim() || null,
          canonicalUrl: canonicalUrl.trim() || null,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        product?: AdminProductDetailRecord;
        message?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        setFeedback({
          type: "error",
          message: payload?.message ?? "Não foi possível atualizar o produto.",
        });
        return;
      }

      if (payload.product) {
        setStatus(payload.product.status);
        setCurrentVersion(payload.product.version);
      }
      setFeedback({
        type: "success",
        message: "Produto salvo com sucesso.",
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Erro ao salvar produto.",
      });
    } finally {
      setIsSavingProduct(false);
    }
  }

  function startEditVariant(variant: AdminProductVariantRecord) {
    setFeedback(null);
    setVariantDraft({
      editingVariantId: variant.id,
      sku: variant.sku,
      gtin: variant.gtin ?? "",
      title: variant.title,
      attributes: recordToPairs(variant.attributes),
      priceReais: formatCentsForInput(variant.priceCents),
      promoPriceReais: formatCentsForInput(variant.promoPriceCents),
      costReais: formatCentsForInput(variant.costCents),
      weightGrams: String(variant.weightGrams),
      heightCm: String(variant.heightCm),
      widthCm: String(variant.widthCm),
      lengthCm: String(variant.lengthCm),
      isActive: variant.isActive,
    });
    setShowVariantForm(true);
  }

  async function handleSaveVariant(event: FormEvent) {
    event.preventDefault();
    if (!product) return;

    setFeedback(null);
    setIsSavingVariant(true);
    try {
      const payloadData = buildVariantPayload(variantDraft);
      const isEdit = Boolean(variantDraft.editingVariantId);
      const response = await fetch(`/api/admin/products/${product.id}/variants`, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(
          isEdit
            ? { variantId: variantDraft.editingVariantId, ...payloadData }
            : payloadData,
        ),
      });

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        setFeedback({
          type: "error",
          message: payload?.message ?? "Não foi possível salvar a variante.",
        });
        return;
      }

      setVariantDraft(EMPTY_VARIANT_DRAFT);
      setShowVariantForm(false);
      setFeedback({
        type: "success",
        message: isEdit
          ? "Variante atualizada com sucesso."
          : "Nova variante adicionada ao produto.",
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Erro ao salvar variante.",
      });
    } finally {
      setIsSavingVariant(false);
    }
  }

  async function handleVariantQuickAction(
    variantId: string,
    patch: Record<string, unknown>,
    successMsg: string,
  ) {
    if (!product) return;
    setFeedback(null);
    try {
      const response = await fetch(`/api/admin/products/${product.id}/variants`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ variantId, ...patch }),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        setFeedback({
          type: "error",
          message: payload?.message ?? "Não foi possível atualizar a variante.",
        });
        return;
      }
      setFeedback({ type: "success", message: successMsg });
      router.refresh();
    } catch {
      setFeedback({ type: "error", message: "Erro de comunicação ao atualizar variante." });
    }
  }

  async function uploadMultipleGalleryFiles(fileList: FileList | File[]) {
    if (!product) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setFeedback(null);
    setIsUploadingGallery(true);
    let uploadedCount = 0;

    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append("scope", "products");
        fd.append("prefixHint", product.slug || product.name);
        fd.append("file", file);

        const uploadRes = await fetch("/api/admin/media/upload", {
          method: "POST",
          body: fd,
        });
        const uploadPayload = (await uploadRes.json().catch(() => null)) as {
          ok?: boolean;
          storagePath?: string;
          message?: string;
        } | null;

        if (!uploadRes.ok || !uploadPayload?.ok || !uploadPayload.storagePath) {
          setFeedback({
            type: "error",
            message: uploadPayload?.message ?? `Falha ao enviar ${file.name}.`,
          });
          continue;
        }

        const attachRes = await fetch(`/api/admin/products/${product.id}/images`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({
            storagePath: uploadPayload.storagePath,
            altText: product.name,
            variantId: null,
            isPrimary: product.images.length === 0 && uploadedCount === 0,
          }),
        });

        if (!attachRes.ok) {
          // Limpa órfão do Storage se o vínculo falhar.
          await fetch("/api/admin/media/upload", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ storagePath: uploadPayload.storagePath }),
          }).catch(() => undefined);

          const attachPayload = (await attachRes.json().catch(() => null)) as {
            message?: string;
          } | null;
          setFeedback({
            type: "error",
            message: attachPayload?.message ?? "Falha ao registrar imagem no produto.",
          });
          continue;
        }

        uploadedCount += 1;
      }

      if (uploadedCount > 0) {
        setFeedback({
          type: "success",
          message: `${uploadedCount} imagem(ns) adicionada(s) à galeria.`,
        });
        router.refresh();
      }
    } finally {
      setIsUploadingGallery(false);
    }
  }

  function handleGalleryFileInput(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files) {
      void uploadMultipleGalleryFiles(event.target.files);
      event.target.value = "";
    }
  }

  function handleGalleryDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDraggingOver(false);
    if (event.dataTransfer.files?.length) {
      void uploadMultipleGalleryFiles(event.dataTransfer.files);
    }
  }

  async function handleGalleryPatch(body: Record<string, unknown>, successMsg: string) {
    if (!product) return;
    setFeedback(null);
    setBusyImageId(String(body.imageId ?? "reorder"));
    try {
      const response = await fetch(`/api/admin/products/${product.id}/images`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(body),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        setFeedback({
          type: "error",
          message: payload?.message ?? "Não foi possível atualizar a galeria.",
        });
        return;
      }
      setFeedback({ type: "success", message: successMsg });
      router.refresh();
    } finally {
      setBusyImageId(null);
    }
  }

  async function handleDeleteImage(imageId: string) {
    if (!product) return;
    setFeedback(null);
    setBusyImageId(imageId);
    try {
      const response = await fetch(`/api/admin/products/${product.id}/images`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ imageId }),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        setFeedback({
          type: "error",
          message: payload?.message ?? "Não foi possível remover a imagem.",
        });
        return;
      }

      setFeedback({ type: "success", message: "Imagem removida do produto e do Storage." });
      router.refresh();
    } finally {
      setBusyImageId(null);
    }
  }

  function moveImagePosition(index: number, direction: -1 | 1) {
    if (!product) return;
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= product.images.length) return;
    const orderedIds = product.images.map((img) => img.id);
    const [moved] = orderedIds.splice(index, 1);
    if (!moved) return;
    orderedIds.splice(nextIndex, 0, moved);
    void handleGalleryPatch(
      { action: "reorder", orderedIds },
      "Ordem da galeria atualizada.",
    );
  }

  const previewTitle = seoTitle.trim() || name.trim() || "Nome do Produto — VarejoMix";
  const previewDesc =
    seoDescription.trim() ||
    shortDescription.trim() ||
    "Descrição resumida exibida nos mecanismos de busca.";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/produtos"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Voltar</span>
          </Link>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {mode === "create" ? "Cadastrar Novo Produto" : product?.name}
            </h2>
            <p className="text-xs text-slate-500">
              {mode === "create"
                ? "Preencha informações principais e variante inicial para liberar a galeria."
                : `Versão v${currentVersion} · /produto/${product?.slug}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === "edit" && product?.status === "published" && (
            <Link
              href={`/produto/${product.slug}`}
              target="_blank"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-[#6A00FF] hover:bg-slate-50"
            >
              <span>Ver na vitrine</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
          {mode === "edit" && (
            <>
              <button
                type="button"
                disabled={isSavingProduct}
                onClick={() => void handleSaveProduct(undefined, "draft")}
                className="h-9 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Salvar rascunho
              </button>
              <button
                type="button"
                disabled={isSavingProduct}
                onClick={() => void handleSaveProduct(undefined, "published")}
                className="h-9 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
              >
                Publicar produto
              </button>
            </>
          )}
        </div>
      </div>

      {migration0008Pending && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Migration 0008 pendente no banco remoto: campos de tags, canonical_url, versionamento e
            upload no bucket catalog-media aguardam aplicação remota.
          </span>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {activeCategories.length === 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Cadastre pelo menos uma categoria ativa em{" "}
          <Link href="/admin/categorias" className="font-bold underline">
            Categorias
          </Link>{" "}
          antes de salvar novos produtos.
        </div>
      )}

      <form onSubmit={(e) => void handleSaveProduct(e)} className="space-y-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">
            1. Informações Gerais &amp; Vitrine
          </h3>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Nome do produto *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={200}
                value={name}
                onChange={(e) => {
                  const next = e.target.value;
                  setName(next);
                  if (!slugLocked) {
                    setSlug(slugifyCatalogValue(next));
                  }
                }}
                placeholder="Ex: Fone Bluetooth Anc Pro Studio"
                className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Slug (URL pública) *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={200}
                value={slug}
                onChange={(e) => {
                  setSlugLocked(true);
                  setSlug(slugifyCatalogValue(e.target.value));
                }}
                placeholder="fone-bluetooth-anc-pro-studio"
                className="h-10 w-full rounded-xl border border-slate-300 px-3 font-mono text-xs text-slate-900 outline-none focus:border-[#6A00FF]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Categoria *
              </label>
              <select
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              >
                <option value="">Selecione...</option>
                {activeCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {"— ".repeat(cat.depth)}
                    {cat.name}
                    {!cat.isActive ? " (Inativa)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Marca (opcional)
              </label>
              <select
                value={brandId}
                onChange={(e) => setBrandId(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              >
                <option value="">Sem marca</option>
                {activeBrands.map((brand) => (
                  <option key={brand.id} value={brand.id}>
                    {brand.name}
                    {!brand.isActive ? " (Inativa)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Status editorial
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProductStatus)}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              >
                <option value="draft">Rascunho (oculto da loja)</option>
                <option value="published">Publicado na vitrine</option>
                <option value="archived">Arquivado</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Tags (separadas por vírgula)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="bluetooth, sem-fio, home-office"
                className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Descrição curta (resumo acima da dobra)
              </label>
              <input
                type="text"
                maxLength={500}
                value={shortDescription}
                onChange={(e) => setShortDescription(e.target.value)}
                placeholder="Resumo objetivo dos principais diferenciais do item."
                className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Descrição completa / Ficha técnica
              </label>
              <textarea
                rows={5}
                maxLength={20000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Especificações técnicas, conteúdo da embalagem e recomendações de uso."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              />
            </div>

            <div className="md:col-span-2 grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isBestSeller}
                  onChange={(e) => setIsBestSeller(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#6A00FF]"
                />
                <span>Destacar em Mais Vendidos (Home)</span>
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDailyDeal}
                  onChange={(e) => setIsDailyDeal(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#6A00FF]"
                />
                <span>Destacar em Ofertas do Dia (Home)</span>
              </label>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Fim da oferta do dia (opcional)
                </label>
                <input
                  type="datetime-local"
                  value={dailyDealEndsAt}
                  disabled={!isDailyDeal}
                  onChange={(e) => setDailyDealEndsAt(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 disabled:opacity-50"
                />
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">
            2. SEO &amp; Preview nos Buscadores
          </h3>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                SEO Título
              </label>
              <input
                type="text"
                maxLength={120}
                value={seoTitle}
                onChange={(e) => setSeoTitle(e.target.value)}
                placeholder="Título para Google / OpenGraph"
                className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Canonical URL (opcional)
              </label>
              <input
                type="text"
                value={canonicalUrl}
                onChange={(e) => setCanonicalUrl(e.target.value)}
                placeholder={`/produto/${slug || "meu-produto"}`}
                className="h-10 w-full rounded-xl border border-slate-300 px-3 font-mono text-xs text-slate-900 outline-none focus:border-[#6A00FF]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                SEO Meta Descrição
              </label>
              <textarea
                rows={2}
                maxLength={320}
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              />
            </div>

            <div className="md:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Preview de snippet SEO
              </p>
              <p className="mt-1.5 text-xs text-emerald-700">
                https://varejomix.com.br/produto/{slug || "slug-do-produto"}
              </p>
              <p className="text-base font-semibold text-[#1a0dab] line-clamp-1">{previewTitle}</p>
              <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">{previewDesc}</p>
            </div>
          </div>

          {mode === "edit" && (
            <div className="mt-5 flex justify-end border-t border-slate-100 pt-4">
              <button
                type="submit"
                disabled={isSavingProduct || !categoryId}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#6A00FF] px-5 text-sm font-semibold text-white hover:bg-[#5800D6] disabled:opacity-60 cursor-pointer"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{isSavingProduct ? "Salvando..." : "Salvar informações gerais"}</span>
              </button>
            </div>
          )}
        </section>

        {mode === "create" && (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">
              3. Variante Inicial (SKU, Preço BRL, Custo e Logística)
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Todo produto inicia com pelo menos 1 SKU com peso e dimensões obrigatórias.
            </p>

            <VariantFieldsBlock draft={variantDraft} onChange={setVariantDraft} />

            <div className="mt-6 flex justify-end border-t border-slate-100 pt-4">
              <button
                type="submit"
                disabled={isSavingProduct || !categoryId}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#6A00FF] px-6 text-sm font-semibold text-white hover:bg-[#5800D6] disabled:opacity-60 cursor-pointer"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSavingProduct
                    ? "Salvando produto..."
                    : "Salvar produto e liberar galeria / variantes"}
                </span>
              </button>
            </div>
          </section>
        )}
      </form>

      {mode === "edit" && product && (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">
                  3. Variantes &amp; SKUs ({product.variants.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Preços em centavos (BRL), custo interno (somente admin), GTIN/EAN e dimensões
                  logísticas. Combinações duplicadas de atributos são bloqueadas.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setVariantDraft(EMPTY_VARIANT_DRAFT);
                  setShowVariantForm((prev) => !prev);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#6A00FF] px-3.5 text-xs font-semibold text-white hover:bg-[#5800D6] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{showVariantForm ? "Fechar formulário" : "Nova variante"}</span>
              </button>
            </div>

            {showVariantForm && (
              <form
                onSubmit={handleSaveVariant}
                className="mt-4 rounded-xl border border-[#6A00FF]/25 bg-slate-50 p-4"
              >
                <h4 className="text-xs font-bold uppercase tracking-wide text-[#6A00FF]">
                  {variantDraft.editingVariantId ? "Editar Variante" : "Adicionar Variante"}
                </h4>
                <VariantFieldsBlock draft={variantDraft} onChange={setVariantDraft} />
                <div className="mt-4 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowVariantForm(false);
                      setVariantDraft(EMPTY_VARIANT_DRAFT);
                    }}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingVariant}
                    className="h-9 rounded-lg bg-[#6A00FF] px-4 text-xs font-semibold text-white hover:bg-[#5800D6] disabled:opacity-60 cursor-pointer"
                  >
                    {isSavingVariant ? "Salvando..." : "Salvar variante"}
                  </button>
                </div>
              </form>
            )}

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold uppercase text-slate-500">
                    <th className="px-3 py-2.5">SKU / Variante</th>
                    <th className="px-3 py-2.5">Atributos</th>
                    <th className="px-3 py-2.5">Preço / Custo</th>
                    <th className="px-3 py-2.5">Logística</th>
                    <th className="px-3 py-2.5">Saldo</th>
                    <th className="px-3 py-2.5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {product.variants.map((variant) => (
                    <tr key={variant.id} className="hover:bg-slate-50">
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-900">{variant.title}</p>
                        <p className="font-mono text-[11px] text-slate-600">{variant.sku}</p>
                        {variant.gtin && (
                          <p className="font-mono text-[10px] text-slate-400">
                            EAN: {variant.gtin}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          {Object.keys(variant.attributes).length > 0 ? (
                            Object.entries(variant.attributes).map(([k, v]) => (
                              <span
                                key={k}
                                className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700"
                              >
                                {k}: {v}
                              </span>
                            ))
                          ) : (
                            <span className="text-slate-400">Sem atributos</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        {variant.promoPriceCents ? (
                          <>
                            <p className="font-bold text-[#6A00FF]">
                              {formatBrlFromCents(variant.promoPriceCents)}
                            </p>
                            <p className="text-[11px] text-slate-400 line-through">
                              {formatBrlFromCents(variant.priceCents)}
                            </p>
                          </>
                        ) : (
                          <p className="font-bold text-slate-900">
                            {formatBrlFromCents(variant.priceCents)}
                          </p>
                        )}
                        {variant.costCents !== null && (
                          <p className="text-[11px] text-slate-500">
                            Custo: {formatBrlFromCents(variant.costCents)}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        <p>{variant.weightGrams} g</p>
                        <p className="text-[11px] text-slate-500">
                          {variant.heightCm}×{variant.widthCm}×{variant.lengthCm} cm
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-900">
                          {variant.availableQty} disp.
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Físico: {variant.physicalQty} · Res: {variant.reservedQty}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditVariant(variant)}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            Editar
                          </button>
                          {!variant.archivedAt && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleVariantQuickAction(
                                  variant.id,
                                  { isActive: !variant.isActive },
                                  variant.isActive ? "Variante desativada." : "Variante reativada.",
                                )
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              {variant.isActive ? "Desativar" : "Ativar"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">
                  4. Galeria de Imagens ({product.images.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Arraste várias imagens ou clique para enviar ao bucket catalog-media. Defina
                  imagem principal, ordem e texto alternativo (alt).
                </p>
              </div>
              <Link
                href="/admin/estoque"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6A00FF] hover:underline"
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Movimentar estoque deste produto</span>
              </Link>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingOver(true);
              }}
              onDragLeave={() => setIsDraggingOver(false)}
              onDrop={handleGalleryDrop}
              className={`mt-4 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition ${
                isDraggingOver
                  ? "border-[#6A00FF] bg-[#6A00FF]/5"
                  : "border-slate-300 bg-slate-50"
              }`}
            >
              <UploadCloud className="h-8 w-8 text-[#6A00FF]" aria-hidden="true" />
              <p className="mt-2 text-sm font-semibold text-slate-800">
                {isUploadingGallery
                  ? "Enviando imagens para o Storage..."
                  : "Solte imagens aqui ou clique para selecionar"}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Formatos aceitos: JPEG, PNG, WebP ou AVIF até 5 MB cada.
              </p>
              <label className="mt-3 inline-flex h-9 items-center gap-2 rounded-xl bg-[#6A00FF] px-4 text-xs font-semibold text-white hover:bg-[#5800D6] cursor-pointer">
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                <span>Selecionar imagens</span>
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  disabled={isUploadingGallery}
                  onChange={handleGalleryFileInput}
                  className="sr-only"
                />
              </label>
            </div>

            {product.images.length > 0 && (
              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {product.images.map((img, index) => {
                  const altValue = altEdits[img.id] ?? img.altText;
                  return (
                    <div
                      key={img.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-3"
                    >
                      <div>
                        <div className="relative h-44 w-full overflow-hidden rounded-lg border border-slate-200 bg-white">
                          {img.publicUrl && (
                            <Image
                              src={img.publicUrl}
                              alt={img.altText}
                              fill
                              sizes="280px"
                              className="object-contain p-2"
                            />
                          )}
                          {img.isPrimary && (
                            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-[#6A00FF] px-2 py-0.5 text-[10px] font-bold text-white">
                              <Star className="h-3 w-3 fill-white" aria-hidden="true" />
                              Principal
                            </span>
                          )}
                        </div>

                        <div className="mt-2.5 flex gap-1.5">
                          <input
                            type="text"
                            value={altValue}
                            onChange={(e) =>
                              setAltEdits((prev) => ({ ...prev, [img.id]: e.target.value }))
                            }
                            placeholder="Texto alternativo (alt)"
                            className="h-8 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800"
                          />
                          <button
                            type="button"
                            disabled={busyImageId === img.id}
                            onClick={() =>
                              void handleGalleryPatch(
                                {
                                  action: "update_meta",
                                  imageId: img.id,
                                  altText: altValue.trim() || product.name,
                                  variantId: img.variantId,
                                },
                                "Texto alternativo salvo.",
                              )
                            }
                            className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            Alt
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-200 pt-2.5">
                        <div className="flex gap-1">
                          <button
                            type="button"
                            disabled={index === 0 || busyImageId !== null}
                            onClick={() => moveImagePosition(index, -1)}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                            aria-label="Mover imagem para cima"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={
                              index === product.images.length - 1 || busyImageId !== null
                            }
                            onClick={() => moveImagePosition(index, 1)}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                            aria-label="Mover imagem para baixo"
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="flex gap-1.5">
                          {!img.isPrimary && (
                            <button
                              type="button"
                              disabled={busyImageId === img.id}
                              onClick={() =>
                                void handleGalleryPatch(
                                  { action: "set_primary", imageId: img.id },
                                  "Imagem principal definida.",
                                )
                              }
                              className="h-7 rounded-lg border border-[#6A00FF]/30 bg-white px-2 text-[11px] font-semibold text-[#6A00FF] hover:bg-[#6A00FF]/5 cursor-pointer"
                            >
                              Tornar principal
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyImageId === img.id}
                            onClick={() => void handleDeleteImage(img.id)}
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-red-200 bg-white px-2 text-[11px] font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function VariantFieldsBlock({
  draft,
  onChange,
}: {
  draft: VariantDraftState;
  onChange: (next: VariantDraftState) => void;
}) {
  return (
    <div className="mt-4 grid gap-4 md:grid-cols-3">
      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-700">SKU *</label>
        <input
          type="text"
          required
          minLength={2}
          maxLength={64}
          value={draft.sku}
          onChange={(e) => onChange({ ...draft, sku: e.target.value })}
          placeholder="VMX-ANC-BLK"
          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900"
        />
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-700">
          Título da variante *
        </label>
        <input
          type="text"
          required
          value={draft.title}
          onChange={(e) => onChange({ ...draft, title: e.target.value })}
          placeholder="Preto / Bivolt"
          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
        />
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-700">
          GTIN / EAN (opcional)
        </label>
        <input
          type="text"
          value={draft.gtin}
          onChange={(e) => onChange({ ...draft, gtin: e.target.value })}
          placeholder="7891234567890"
          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900"
        />
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-700">
          Preço de venda (R$) *
        </label>
        <input
          type="text"
          required
          value={draft.priceReais}
          onChange={(e) => onChange({ ...draft, priceReais: e.target.value })}
          placeholder="299,90"
          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
        />
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-700">
          Preço promocional (R$)
        </label>
        <input
          type="text"
          value={draft.promoPriceReais}
          onChange={(e) => onChange({ ...draft, promoPriceReais: e.target.value })}
          placeholder="249,90"
          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
        />
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-700">
          Custo unitário (R$, interno admin)
        </label>
        <input
          type="text"
          value={draft.costReais}
          onChange={(e) => onChange({ ...draft, costReais: e.target.value })}
          placeholder="145,00"
          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
        />
      </div>

      <div className="md:col-span-3 grid gap-3 sm:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Peso (g) *</label>
          <input
            type="number"
            required
            min={1}
            value={draft.weightGrams}
            onChange={(e) => onChange({ ...draft, weightGrams: e.target.value })}
            className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Altura (cm) *</label>
          <input
            type="number"
            step="0.1"
            min="0.1"
            required
            value={draft.heightCm}
            onChange={(e) => onChange({ ...draft, heightCm: e.target.value })}
            className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Largura (cm) *
          </label>
          <input
            type="number"
            step="0.1"
            min="0.1"
            required
            value={draft.widthCm}
            onChange={(e) => onChange({ ...draft, widthCm: e.target.value })}
            className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Comprimento (cm) *
          </label>
          <input
            type="number"
            step="0.1"
            min="0.1"
            required
            value={draft.lengthCm}
            onChange={(e) => onChange({ ...draft, lengthCm: e.target.value })}
            className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
          />
        </div>
      </div>

      <div className="md:col-span-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700">
            Atributos da variante (ex: Cor, Tamanho, Voltagem)
          </span>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...draft,
                attributes: [...draft.attributes, { key: "", value: "" }],
              })
            }
            className="text-xs font-semibold text-[#6A00FF] hover:underline cursor-pointer"
          >
            + Adicionar atributo
          </button>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          {draft.attributes.map((pair, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Atributo (ex: Cor)"
                value={pair.key}
                onChange={(e) => {
                  const copy = [...draft.attributes];
                  copy[idx] = { ...pair, key: e.target.value };
                  onChange({ ...draft, attributes: copy });
                }}
                className="h-8 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              />
              <input
                type="text"
                placeholder="Valor (ex: Preto)"
                value={pair.value}
                onChange={(e) => {
                  const copy = [...draft.attributes];
                  copy[idx] = { ...pair, value: e.target.value };
                  onChange({ ...draft, attributes: copy });
                }}
                className="h-8 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              />
              {draft.attributes.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...draft,
                      attributes: draft.attributes.filter((_, i) => i !== idx),
                    })
                  }
                  className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-500 hover:text-red-600 cursor-pointer"
                  aria-label="Remover atributo"
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 pt-1 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.isActive}
            onChange={(e) => onChange({ ...draft, isActive: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-[#6A00FF]"
          />
          <span>Variante ativa e vendável</span>
        </label>
      </div>
    </div>
  );
}
