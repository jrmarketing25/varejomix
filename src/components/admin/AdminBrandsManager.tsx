"use client";

import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  Award,
  CheckCircle2,
  Edit3,
  ExternalLink,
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
import type { AdminBrandRecord } from "@/services/admin-brands.service";

interface AdminBrandsManagerProps {
  initialBrands: AdminBrandRecord[];
  migration0008Pending: boolean;
  loadError: string | null;
}

type StatusFilter = "non_archived" | "active" | "inactive" | "archived";

interface BrandFormState {
  id: string | null;
  name: string;
  slug: string;
  description: string;
  websiteUrl: string;
  logoPath: string | null;
  isActive: boolean;
  seoTitle: string;
  seoDescription: string;
}

const EMPTY_FORM: BrandFormState = {
  id: null,
  name: "",
  slug: "",
  description: "",
  websiteUrl: "",
  logoPath: null,
  isActive: true,
  seoTitle: "",
  seoDescription: "",
};

export function AdminBrandsManager({
  initialBrands,
  migration0008Pending,
  loadError,
}: AdminBrandsManagerProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("non_archived");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [slugLocked, setSlugLocked] = useState(false);
  const [form, setForm] = useState<BrandFormState>(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const filteredBrands = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialBrands.filter((brand) => {
      if (statusFilter === "non_archived" && brand.archivedAt) return false;
      if (statusFilter === "active" && (brand.archivedAt || !brand.isActive)) return false;
      if (statusFilter === "inactive" && (brand.archivedAt || brand.isActive)) return false;
      if (statusFilter === "archived" && !brand.archivedAt) return false;
      if (!q) return true;
      return (
        brand.name.toLowerCase().includes(q) || brand.slug.toLowerCase().includes(q)
      );
    });
  }, [initialBrands, search, statusFilter]);

  function openNewForm() {
    setFeedback(null);
    setForm(EMPTY_FORM);
    setSlugLocked(false);
    setIsFormOpen(true);
  }

  function openEditForm(brand: AdminBrandRecord) {
    setFeedback(null);
    setForm({
      id: brand.id,
      name: brand.name,
      slug: brand.slug,
      description: brand.description ?? "",
      websiteUrl: brand.websiteUrl ?? "",
      logoPath: brand.logoPath,
      isActive: brand.isActive,
      seoTitle: brand.seoTitle ?? "",
      seoDescription: brand.seoDescription ?? "",
    });
    setSlugLocked(true);
    setIsFormOpen(true);
  }

  async function handleLogoUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setFeedback(null);
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("scope", "brands");
      formData.append("prefixHint", form.slug || form.name || "marca");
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
          message: payload?.message ?? "Não foi possível enviar o logotipo da marca.",
        });
        return;
      }

      setForm((prev) => ({ ...prev, logoPath: payload.storagePath ?? null }));
      setFeedback({
        type: "success",
        message: "Logotipo enviado para o bucket catalog-media.",
      });
    } catch {
      setFeedback({
        type: "error",
        message: "Erro de rede ao enviar logotipo.",
      });
    } finally {
      setIsUploading(false);
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    setIsSaving(true);

    const body = {
      name: form.name.trim(),
      slug: (form.slug || slugifyCatalogValue(form.name)).trim().toLowerCase(),
      description: form.description.trim() || null,
      logoPath: form.logoPath,
      websiteUrl: form.websiteUrl.trim() || null,
      isActive: form.isActive,
      seoTitle: form.seoTitle.trim() || null,
      seoDescription: form.seoDescription.trim() || null,
    };

    try {
      const endpoint = form.id ? `/api/admin/brands/${form.id}` : "/api/admin/brands";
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
          message: payload?.message ?? "Não foi possível salvar a marca.",
        });
        return;
      }

      setIsFormOpen(false);
      setFeedback({
        type: "success",
        message: form.id
          ? "Marca atualizada com sucesso."
          : "Marca cadastrada com sucesso.",
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        message: "Erro de comunicação ao salvar a marca.",
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleQuickPatch(
    brand: AdminBrandRecord,
    patch: Record<string, unknown>,
    successMessage: string,
  ) {
    setFeedback(null);
    setBusyId(brand.id);
    try {
      const response = await fetch(`/api/admin/brands/${brand.id}`, {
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
          message: payload?.message ?? "Não foi possível atualizar a marca.",
        });
        return;
      }

      setFeedback({ type: "success", message: successMessage });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        message: "Erro de rede ao atualizar a marca.",
      });
    } finally {
      setBusyId(null);
    }
  }

  const logoPreviewUrl = buildCatalogMediaUrl(form.logoPath);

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
            (descrição, site oficial, SEO de marcas e bucket catalog-media) aguardam aplicação remota.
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
              Marcas Cadastradas ({initialBrands.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Gerencie logotipos, URL oficial e visibilidade das marcas vinculadas aos produtos.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#6A00FF] px-4 text-sm font-semibold text-white transition hover:bg-[#5800D6] cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Nova marca</span>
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
              placeholder="Buscar marca por nome ou slug..."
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
            <h3 className="text-base font-bold text-slate-900">
              {form.id ? "Editar Marca" : "Cadastrar Nova Marca"}
            </h3>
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
                Nome da marca *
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
                placeholder="Ex: Logitech"
                className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Slug *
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
                placeholder="logitech"
                className="h-10 w-full rounded-xl border border-slate-300 px-3 font-mono text-xs text-slate-900 outline-none focus:border-[#6A00FF]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Site oficial (opcional)
              </label>
              <input
                type="url"
                value={form.websiteUrl}
                onChange={(e) => setForm((prev) => ({ ...prev, websiteUrl: e.target.value }))}
                placeholder="https://www.marca.com.br"
                className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              />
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
                placeholder="Produtos originais da marca..."
                className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Descrição da marca
              </label>
              <textarea
                rows={2}
                maxLength={1000}
                value={form.description}
                onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              />
            </div>

            <div className="md:col-span-2">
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
                className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Logotipo (Storage catalog-media, até 5 MB)
              </label>
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
                {logoPreviewUrl ? (
                  <div className="relative h-16 w-28 overflow-hidden rounded-lg border border-slate-200 bg-white">
                    <Image
                      src={logoPreviewUrl}
                      alt={form.name || "Logotipo da marca"}
                      fill
                      sizes="112px"
                      className="object-contain p-1.5"
                    />
                  </div>
                ) : (
                  <div className="flex h-16 w-28 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400">
                    <Award className="h-6 w-6" aria-hidden="true" />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                    <ImagePlus className="h-4 w-4 text-[#6A00FF]" aria-hidden="true" />
                    <span>{isUploading ? "Enviando..." : "Enviar logotipo"}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      onChange={handleLogoUpload}
                      disabled={isUploading}
                      className="sr-only"
                    />
                  </label>
                  {form.logoPath && (
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, logoPath: null }))}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Remover</span>
                    </button>
                  )}
                </div>
              </div>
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
                <span>Marca ativa na vitrine</span>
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
                  {isSaving ? "Salvando..." : form.id ? "Salvar alterações" : "Criar marca"}
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">Marca</th>
                <th className="px-4 py-3">Slug</th>
                <th className="px-4 py-3">Site</th>
                <th className="px-4 py-3">Produtos</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBrands.map((brand) => (
                <tr key={brand.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-3">
                      <div className="relative h-10 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                        {brand.logoUrl ? (
                          <Image
                            src={brand.logoUrl}
                            alt={brand.name}
                            fill
                            sizes="56px"
                            className="object-contain p-1"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-400">
                            <Award className="h-4 w-4" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      <span className="font-semibold text-slate-900">{brand.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-slate-600">{brand.slug}</td>
                  <td className="px-4 py-3.5 text-xs text-slate-500">
                    {brand.websiteUrl ? (
                      <a
                        href={brand.websiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#6A00FF] hover:underline"
                      >
                        <span>Visitar</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    ) : (
                      <span>—</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                      {brand.productCount}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    {brand.archivedAt ? (
                      <span className="inline-flex rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                        Arquivada
                      </span>
                    ) : brand.isActive ? (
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
                        onClick={() => openEditForm(brand)}
                        disabled={busyId === brand.id}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Editar</span>
                      </button>

                      {!brand.archivedAt && (
                        <button
                          type="button"
                          onClick={() =>
                            handleQuickPatch(
                              brand,
                              { isActive: !brand.isActive },
                              brand.isActive ? "Marca desativada." : "Marca reativada.",
                            )
                          }
                          disabled={busyId === brand.id}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          {brand.isActive ? (
                            <ToggleRight className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <ToggleLeft className="h-4 w-4 text-slate-400" aria-hidden="true" />
                          )}
                        </button>
                      )}

                      {brand.archivedAt ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleQuickPatch(
                              brand,
                              { archiveAction: "restore" },
                              "Marca restaurada.",
                            )
                          }
                          disabled={busyId === brand.id}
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
                              brand,
                              { archiveAction: "archive" },
                              "Marca arquivada.",
                            )
                          }
                          disabled={busyId === brand.id}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}

              {filteredBrands.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                    Nenhuma marca encontrada para os filtros aplicados.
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
