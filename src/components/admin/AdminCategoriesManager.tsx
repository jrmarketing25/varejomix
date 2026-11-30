"use client";

import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  CheckCircle2,
  Edit3,
  FolderTree,
  ImagePlus,
  Plus,
  Search,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { buildCatalogMediaUrl, slugifyCatalogValue } from "@/lib/catalog-media";
import type { AdminCategoryRecord } from "@/services/admin-categories.service";

interface AdminCategoriesManagerProps {
  initialCategories: AdminCategoryRecord[];
  migration0008Pending: boolean;
  loadError: string | null;
}

type StatusFilter = "non_archived" | "active" | "inactive" | "archived";

interface CategoryFormState {
  id: string | null;
  name: string;
  slug: string;
  parentId: string;
  description: string;
  iconName: string;
  sortOrder: string;
  isActive: boolean;
  imagePath: string | null;
  seoTitle: string;
  seoDescription: string;
}

const EMPTY_FORM: CategoryFormState = {
  id: null,
  name: "",
  slug: "",
  parentId: "",
  description: "",
  iconName: "",
  sortOrder: "0",
  isActive: true,
  imagePath: null,
  seoTitle: "",
  seoDescription: "",
};

function collectDescendantIds(
  rootId: string,
  categories: AdminCategoryRecord[],
): Set<string> {
  const blocked = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const cat of categories) {
      if (cat.parentId && blocked.has(cat.parentId) && !blocked.has(cat.id)) {
        blocked.add(cat.id);
        changed = true;
      }
    }
  }
  return blocked;
}

export function AdminCategoriesManager({
  initialCategories,
  migration0008Pending,
  loadError,
}: AdminCategoriesManagerProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("non_archived");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [slugLocked, setSlugLocked] = useState(false);
  const [form, setForm] = useState<CategoryFormState>(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const orderedCategories = useMemo(() => {
    const byParent = new Map<string | null, AdminCategoryRecord[]>();
    for (const item of initialCategories) {
      const bucket = byParent.get(item.parentId) ?? [];
      bucket.push(item);
      byParent.set(item.parentId, bucket);
    }

    for (const bucket of byParent.values()) {
      bucket.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    }

    const result: AdminCategoryRecord[] = [];
    const seen = new Set<string>();

    function visit(parentId: string | null) {
      const children = byParent.get(parentId) ?? [];
      for (const child of children) {
        if (seen.has(child.id)) continue;
        seen.add(child.id);
        result.push(child);
        visit(child.id);
      }
    }

    visit(null);
    for (const item of initialCategories) {
      if (!seen.has(item.id)) {
        result.push(item);
      }
    }
    return result;
  }, [initialCategories]);

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orderedCategories.filter((cat) => {
      if (statusFilter === "non_archived" && cat.archivedAt) return false;
      if (statusFilter === "active" && (cat.archivedAt || !cat.isActive)) return false;
      if (statusFilter === "inactive" && (cat.archivedAt || cat.isActive)) return false;
      if (statusFilter === "archived" && !cat.archivedAt) return false;
      if (!q) return true;
      return (
        cat.name.toLowerCase().includes(q) ||
        cat.slug.toLowerCase().includes(q) ||
        (cat.parentName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [orderedCategories, search, statusFilter]);

  const blockedParentIds = useMemo(() => {
    if (!form.id) return new Set<string>();
    return collectDescendantIds(form.id, initialCategories);
  }, [form.id, initialCategories]);

  const availableParents = useMemo(
    () =>
      orderedCategories.filter(
        (cat) => !cat.archivedAt && !blockedParentIds.has(cat.id),
      ),
    [orderedCategories, blockedParentIds],
  );

  function openNewForm() {
    setFeedback(null);
    setForm({
      ...EMPTY_FORM,
      sortOrder: String((initialCategories.length + 1) * 10),
    });
    setSlugLocked(false);
    setIsFormOpen(true);
  }

  function openEditForm(category: AdminCategoryRecord) {
    setFeedback(null);
    setForm({
      id: category.id,
      name: category.name,
      slug: category.slug,
      parentId: category.parentId ?? "",
      description: category.description ?? "",
      iconName: category.iconName ?? "",
      sortOrder: String(category.sortOrder),
      isActive: category.isActive,
      imagePath: category.imagePath,
      seoTitle: category.seoTitle ?? "",
      seoDescription: category.seoDescription ?? "",
    });
    setSlugLocked(true);
    setIsFormOpen(true);
  }

  async function handleImageUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setFeedback(null);
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("scope", "categories");
      formData.append("prefixHint", form.slug || form.name || "categoria");
      formData.append("file", file);

      const response = await fetch("/api/admin/media/upload", {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        storagePath?: string;
        message?: string;
      } | null;

      if (!response.ok || !payload?.ok || !payload.storagePath) {
        setFeedback({
          type: "error",
          message: payload?.message ?? "Não foi possível enviar a imagem da categoria.",
        });
        return;
      }

      setForm((prev) => ({ ...prev, imagePath: payload.storagePath ?? null }));
      setFeedback({
        type: "success",
        message: "Imagem enviada para o bucket catalog-media.",
      });
    } catch {
      setFeedback({
        type: "error",
        message: "Erro de rede ao enviar imagem da categoria.",
      });
    } finally {
      setIsUploading(false);
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    setIsSaving(true);

    const parsedOrder = Number.parseInt(form.sortOrder, 10);
    const body = {
      parentId: form.parentId || null,
      name: form.name.trim(),
      slug: (form.slug || slugifyCatalogValue(form.name)).trim().toLowerCase(),
      description: form.description.trim() || null,
      imagePath: form.imagePath,
      iconName: form.iconName.trim() || null,
      isActive: form.isActive,
      sortOrder: Number.isNaN(parsedOrder) || parsedOrder < 0 ? 0 : parsedOrder,
      seoTitle: form.seoTitle.trim() || null,
      seoDescription: form.seoDescription.trim() || null,
    };

    try {
      const endpoint = form.id
        ? `/api/admin/categories/${form.id}`
        : "/api/admin/categories";
      const response = await fetch(endpoint, {
        method: form.id ? "PATCH" : "POST",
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
          message: payload?.message ?? "Não foi possível salvar a categoria.",
        });
        return;
      }

      setIsFormOpen(false);
      setFeedback({
        type: "success",
        message: form.id
          ? "Categoria atualizada com sucesso."
          : "Categoria cadastrada com sucesso.",
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        message: "Falha de comunicação ao salvar a categoria.",
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleQuickPatch(
    category: AdminCategoryRecord,
    patch: Record<string, unknown>,
    successMessage: string,
  ) {
    setFeedback(null);
    setBusyId(category.id);
    try {
      const response = await fetch(`/api/admin/categories/${category.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(patch),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        setFeedback({
          type: "error",
          message: payload?.message ?? "Não foi possível concluir a ação na categoria.",
        });
        return;
      }

      setFeedback({ type: "success", message: successMessage });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        message: "Erro de rede ao atualizar a categoria.",
      });
    } finally {
      setBusyId(null);
    }
  }

  const imagePreviewUrl = buildCatalogMediaUrl(form.imagePath);

  return (
    <div className="space-y-6">
      {loadError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{loadError}</span>
        </div>
      )}

      {migration0008Pending && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Banco conectado com migrations 0001–0007. Campos estendidos da Migration 0008
            (ícone, SEO de categorias e bucket catalog-media) aguardam autorização remota.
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

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Árvore de Categorias ({initialCategories.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Organize departamentos, ordem de exibição, hierarquia pai/filho e URLs da vitrine.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#6A00FF] px-4 text-sm font-semibold text-white transition hover:bg-[#5800D6] cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Nova categoria</span>
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, slug ou categoria pai..."
              className="h-10 w-full rounded-xl border border-slate-300 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF] focus:bg-white focus:ring-2 focus:ring-[#6A00FF]/15"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["non_archived", "Não arquivadas"],
                ["active", "Ativas"],
                ["inactive", "Inativas"],
                ["archived", "Arquivadas"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  statusFilter === key
                    ? "bg-[#6A00FF] text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {isFormOpen && (
        <section className="rounded-2xl border border-[#6A00FF]/25 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {form.id ? "Editar Categoria" : "Cadastrar Nova Categoria"}
              </h3>
              <p className="text-xs text-slate-500">
                URL pública: <code>/categoria/{form.slug || "slug-da-categoria"}</code>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              aria-label="Fechar formulário"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleSave} className="mt-5 grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Nome da categoria *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={form.name}
                onChange={(e) => {
                  const nextName = e.target.value;
                  setForm((prev) => ({
                    ...prev,
                    name: nextName,
                    slug: slugLocked ? prev.slug : slugifyCatalogValue(nextName),
                  }));
                }}
                placeholder="Ex: Áudio e Fones"
                className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF] focus:ring-2 focus:ring-[#6A00FF]/15"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Slug (URL) *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={140}
                value={form.slug}
                onChange={(e) => {
                  setSlugLocked(true);
                  setForm((prev) => ({
                    ...prev,
                    slug: slugifyCatalogValue(e.target.value),
                  }));
                }}
                placeholder="audio-e-fones"
                className="h-10 w-full rounded-xl border border-slate-300 px-3 font-mono text-xs text-slate-900 outline-none focus:border-[#6A00FF] focus:ring-2 focus:ring-[#6A00FF]/15"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Categoria pai (opcional)
              </label>
              <select
                value={form.parentId}
                onChange={(e) => setForm((prev) => ({ ...prev, parentId: e.target.value }))}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              >
                <option value="">Categoria raiz (sem pai)</option>
                {availableParents.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {"— ".repeat(cat.depth)}
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Ordem de exibição
                </label>
                <input
                  type="number"
                  min={0}
                  max={99999}
                  value={form.sortOrder}
                  onChange={(e) => setForm((prev) => ({ ...prev, sortOrder: e.target.value }))}
                  className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Ícone (opcional)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={form.iconName}
                  onChange={(e) => setForm((prev) => ({ ...prev, iconName: e.target.value }))}
                  placeholder="headphones"
                  className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Descrição
              </label>
              <textarea
                rows={2}
                maxLength={1000}
                value={form.description}
                onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="Descrição exibida na página da categoria."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Imagem da categoria (Storage catalog-media, até 5 MB)
              </label>
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
                {imagePreviewUrl ? (
                  <div className="relative h-16 w-16 overflow-hidden rounded-lg border border-slate-200 bg-white">
                    <Image
                      src={imagePreviewUrl}
                      alt={form.name || "Imagem da categoria"}
                      fill
                      sizes="64px"
                      className="object-contain p-1"
                    />
                  </div>
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400">
                    <FolderTree className="h-6 w-6" aria-hidden="true" />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                    <ImagePlus className="h-4 w-4 text-[#6A00FF]" aria-hidden="true" />
                    <span>{isUploading ? "Enviando..." : "Selecionar imagem"}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      onChange={handleImageUpload}
                      disabled={isUploading}
                      className="sr-only"
                    />
                  </label>
                  {form.imagePath && (
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, imagePath: null }))}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Remover</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                SEO Título
              </label>
              <input
                type="text"
                maxLength={120}
                value={form.seoTitle}
                onChange={(e) => setForm((prev) => ({ ...prev, seoTitle: e.target.value }))}
                placeholder="Título otimizado para buscadores"
                className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                SEO Meta Descrição
              </label>
              <input
                type="text"
                maxLength={320}
                value={form.seoDescription}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, seoDescription: e.target.value }))
                }
                placeholder="Resumo exibido nos resultados de busca"
                className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              />
            </div>

            <div className="flex items-center justify-between md:col-span-2 pt-2 border-t border-slate-100">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, isActive: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-[#6A00FF]"
                />
                <span>Categoria ativa e visível na vitrine</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="h-10 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving || isUploading}
                  className="h-10 rounded-xl bg-[#6A00FF] px-5 text-sm font-semibold text-white hover:bg-[#5800D6] disabled:opacity-60 cursor-pointer"
                >
                  {isSaving ? "Salvando..." : form.id ? "Salvar alterações" : "Criar categoria"}
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">Categoria</th>
                <th className="px-4 py-3">Slug & URL</th>
                <th className="px-4 py-3">Ordem</th>
                <th className="px-4 py-3">Produtos</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCategories.map((category) => (
                <tr key={category.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-3">
                      <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                        {category.imageUrl ? (
                          <Image
                            src={category.imageUrl}
                            alt={category.name}
                            fill
                            sizes="40px"
                            className="object-contain p-0.5"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-400">
                            <FolderTree className="h-4 w-4" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      <div>
                        <p className="font-semibold text-slate-900">
                          {category.depth > 0 && (
                            <span className="mr-1.5 text-slate-400">
                              {"↳ ".repeat(Math.min(category.depth, 3))}
                            </span>
                          )}
                          {category.name}
                        </p>
                        {category.parentName && (
                          <p className="text-xs text-slate-500">Pai: {category.parentName}</p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                    /categoria/{category.slug}
                  </td>
                  <td className="px-4 py-3.5 text-slate-700">{category.sortOrder}</td>
                  <td className="px-4 py-3.5">
                    <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                      {category.productCount}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    {category.archivedAt ? (
                      <span className="inline-flex rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                        Arquivada
                      </span>
                    ) : category.isActive ? (
                      <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        Ativa
                      </span>
                    ) : (
                      <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                        Inativa
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditForm(category)}
                        disabled={busyId === category.id}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Editar</span>
                      </button>

                      {!category.archivedAt && (
                        <button
                          type="button"
                          onClick={() =>
                            handleQuickPatch(
                              category,
                              { isActive: !category.isActive },
                              category.isActive
                                ? "Categoria desativada na vitrine."
                                : "Categoria reativada na vitrine.",
                            )
                          }
                          disabled={busyId === category.id}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          title={category.isActive ? "Desativar" : "Ativar"}
                        >
                          {category.isActive ? (
                            <ToggleRight className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <ToggleLeft className="h-4 w-4 text-slate-400" aria-hidden="true" />
                          )}
                        </button>
                      )}

                      {category.archivedAt ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleQuickPatch(
                              category,
                              { archiveAction: "restore" },
                              "Categoria restaurada.",
                            )
                          }
                          disabled={busyId === category.id}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                        >
                          <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Restaurar</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            handleQuickPatch(
                              category,
                              { archiveAction: "archive" },
                              "Categoria arquivada com preservação de integridade.",
                            )
                          }
                          disabled={busyId === category.id}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                          title={
                            category.totalProductCount > 0
                              ? "Categorias com produtos são arquivadas e nunca excluídas"
                              : "Arquivar categoria"
                          }
                        >
                          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}

              {filteredCategories.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                    Nenhuma categoria encontrada para os filtros aplicados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
