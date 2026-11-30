"use client";

import {
  AlertCircle,
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpDown,
  CheckCircle2,
  MapPin,
  Package,
  Plus,
  Search,
  Warehouse,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import type { AdminRole } from "@/lib/admin/roles";
import type {
  AdminInventoryOverviewResult,
} from "@/services/admin-inventory.service";

interface AdminInventoryManagerProps {
  overview: AdminInventoryOverviewResult | null;
  actorRole: AdminRole;
  loadError: string | null;
}

function generateIdempotencyKey(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function AdminInventoryManager({
  overview,
  actorRole,
  loadError,
}: AdminInventoryManagerProps) {
  const router = useRouter();
  const isAdmin = actorRole === "admin";

  const locations = useMemo(() => overview?.locations ?? [], [overview?.locations]);
  const skuOptions = overview?.skuOptions ?? [];
  const balances = useMemo(() => overview?.balances ?? [], [overview?.balances]);
  const movements = useMemo(() => overview?.movements ?? [], [overview?.movements]);
  const alerts = overview?.alerts ?? {
    outOfStockCount: 0,
    lowStockCount: 0,
    activeLocationsCount: 0,
  };

  // Filtros
  const [search, setSearch] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const [stockFilter, setStockFilter] = useState<
    "all" | "in_stock" | "low_stock" | "out_of_stock"
  >("all");
  const [movementFilter, setMovementFilter] = useState("all");

  // Cadastro de depósito (admin only)
  const [showLocationForm, setShowLocationForm] = useState(false);
  const [locCode, setLocCode] = useState("");
  const [locName, setLocName] = useState("");
  const [locPostalCode, setLocPostalCode] = useState("");
  const [locDefault, setLocDefault] = useState(locations.length === 0);
  const [isCreatingLoc, setIsCreatingLoc] = useState(false);

  // Entrada de estoque
  const [entryVariantId, setEntryVariantId] = useState(skuOptions[0]?.variantId ?? "");
  const [entryLocationId, setEntryLocationId] = useState(
    locations.find((l) => l.isActive)?.id ?? "",
  );
  const [entryQuantity, setEntryQuantity] = useState("10");
  const [entryRefType, setEntryRefType] = useState("purchase_order");
  const [entryRefId, setEntryRefId] = useState("");
  const [entryReason, setEntryReason] = useState("");
  const [entryIdempotency, setEntryIdempotency] = useState(() =>
    generateIdempotencyKey("entry"),
  );
  const [isSubmittingEntry, setIsSubmittingEntry] = useState(false);

  // Ajuste manual (admin only)
  const [adjVariantId, setAdjVariantId] = useState(skuOptions[0]?.variantId ?? "");
  const [adjLocationId, setAdjLocationId] = useState(
    locations.find((l) => l.isActive)?.id ?? "",
  );
  const [adjDelta, setAdjDelta] = useState("");
  const [adjRefType, setAdjRefType] = useState("inventory_audit");
  const [adjRefId, setAdjRefId] = useState("");
  const [adjReason, setAdjReason] = useState("");
  const [adjIdempotency, setAdjIdempotency] = useState(() =>
    generateIdempotencyKey("adj"),
  );
  const [isSubmittingAdj, setIsSubmittingAdj] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const activeLocations = useMemo(
    () => locations.filter((l) => l.isActive),
    [locations],
  );

  const filteredBalances = useMemo(() => {
    const q = search.trim().toLowerCase();
    return balances.filter((b) => {
      if (locationFilter && b.locationId !== locationFilter) return false;
      if (stockFilter !== "all" && b.stockState !== stockFilter) return false;
      if (!q) return true;
      return (
        b.sku.toLowerCase().includes(q) ||
        b.productName.toLowerCase().includes(q) ||
        b.variantTitle.toLowerCase().includes(q)
      );
    });
  }, [balances, search, locationFilter, stockFilter]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter((m) => {
      if (locationFilter && m.locationId !== locationFilter) return false;
      if (movementFilter !== "all" && m.movementType !== movementFilter) return false;
      if (!q) return true;
      return (
        m.sku.toLowerCase().includes(q) ||
        m.productName.toLowerCase().includes(q) ||
        m.reason.toLowerCase().includes(q)
      );
    });
  }, [movements, search, locationFilter, movementFilter]);

  async function handleCreateLocation(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    setIsCreatingLoc(true);

    try {
      const response = await fetch("/api/admin/inventory/locations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          code: locCode.trim().toUpperCase(),
          name: locName.trim(),
          postalCode: locPostalCode.trim(),
          isDefault: locDefault,
          isActive: true,
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        location?: { id: string; name: string };
        message?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        setFeedback({
          type: "error",
          message: payload?.message ?? "Não foi possível cadastrar o depósito.",
        });
        return;
      }

      if (payload.location?.id) {
        setEntryLocationId(payload.location.id);
        setAdjLocationId(payload.location.id);
      }
      setLocCode("");
      setLocName("");
      setLocPostalCode("");
      setLocDefault(false);
      setShowLocationForm(false);
      setFeedback({
        type: "success",
        message: `Depósito ${payload.location?.name ?? ""} cadastrado com sucesso.`,
      });
      router.refresh();
    } catch {
      setFeedback({ type: "error", message: "Erro de comunicação ao criar depósito." });
    } finally {
      setIsCreatingLoc(false);
    }
  }

  async function handleStockEntry(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    setIsSubmittingEntry(true);

    const quantity = Number.parseInt(entryQuantity, 10);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setFeedback({ type: "error", message: "Informe uma quantidade de entrada maior que zero." });
      setIsSubmittingEntry(false);
      return;
    }

    try {
      const response = await fetch("/api/admin/inventory/entry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          variantId: entryVariantId,
          locationId: entryLocationId,
          quantity,
          referenceType: entryRefType,
          referenceId: entryRefId.trim() || null,
          idempotencyKey: entryIdempotency.trim(),
          reason: entryReason.trim(),
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        movement?: { applied: boolean; available_qty: number };
        message?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        setFeedback({
          type: "error",
          message: payload?.message ?? "Não foi possível registrar a entrada de estoque.",
        });
        return;
      }

      setEntryReason("");
      setEntryRefId("");
      setEntryIdempotency(generateIdempotencyKey("entry"));
      setFeedback({
        type: "success",
        message: payload.movement?.applied
          ? `Entrada registrada no ledger. Novo saldo disponível: ${payload.movement.available_qty}.`
          : `Operação idempotente já processada anteriormente (saldo disponível: ${payload.movement?.available_qty ?? 0}).`,
      });
      router.refresh();
    } catch {
      setFeedback({ type: "error", message: "Erro de rede ao lançar entrada de estoque." });
    } finally {
      setIsSubmittingEntry(false);
    }
  }

  async function handleStockAdjustment(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    setIsSubmittingAdj(true);

    const delta = Number.parseInt(adjDelta, 10);
    if (!Number.isInteger(delta) || delta === 0) {
      setFeedback({ type: "error", message: "Informe um delta inteiro diferente de zero." });
      setIsSubmittingAdj(false);
      return;
    }

    try {
      const response = await fetch("/api/admin/inventory/adjustment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          variantId: adjVariantId,
          locationId: adjLocationId,
          quantityDelta: delta,
          referenceType: adjRefType,
          referenceId: adjRefId.trim() || null,
          idempotencyKey: adjIdempotency.trim(),
          reason: adjReason.trim(),
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        movement?: { applied: boolean; available_qty: number };
        message?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        setFeedback({
          type: "error",
          message: payload?.message ?? "Não foi possível executar o ajuste de estoque.",
        });
        return;
      }

      setAdjDelta("");
      setAdjReason("");
      setAdjRefId("");
      setAdjIdempotency(generateIdempotencyKey("adj"));
      setFeedback({
        type: "success",
        message: payload.movement?.applied
          ? `Ajuste auditável gravado. Novo saldo disponível: ${payload.movement.available_qty}.`
          : `Ajuste idempotente já registrado anteriormente (saldo disponível: ${payload.movement?.available_qty ?? 0}).`,
      });
      router.refresh();
    } catch {
      setFeedback({ type: "error", message: "Erro de rede ao executar ajuste." });
    } finally {
      setIsSubmittingAdj(false);
    }
  }

  return (
    <div className="space-y-6">
      {loadError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{loadError}</span>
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

      {/* Resumo rápido de alertas de estoque */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">Depósitos ativos</span>
            <Warehouse className="h-4 w-4 text-[#6A00FF]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{alerts.activeLocationsCount}</p>
          <p className="mt-0.5 text-xs text-slate-500">Locais de armazenamento cadastrados</p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-amber-800">Estoque baixo (&le; 5)</span>
            <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-amber-900">{alerts.lowStockCount}</p>
          <p className="mt-0.5 text-xs text-amber-700">Variantes exigindo reposição</p>
        </div>

        <div className="rounded-2xl border border-red-200 bg-red-50/60 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-red-800">Sem saldo disponível</span>
            <Package className="h-4 w-4 text-red-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-red-900">{alerts.outOfStockCount}</p>
          <p className="mt-0.5 text-xs text-red-700">SKUs esgotados ou sem entrada lançada</p>
        </div>
      </div>

      {/* Depósitos */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Depósitos / Locais de Estoque ({locations.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Os depósitos reais operam em <code>public.inventory_locations</code> sem criação
              automática fictícia.
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowLocationForm((prev) => !prev)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#6A00FF] px-3.5 text-xs font-semibold text-white hover:bg-[#5800D6] cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{showLocationForm ? "Fechar" : "Novo depósito"}</span>
            </button>
          )}
        </div>

        {showLocationForm && isAdmin && (
          <form
            onSubmit={handleCreateLocation}
            className="mt-4 grid gap-3 rounded-xl border border-[#6A00FF]/25 bg-slate-50 p-4 md:grid-cols-5"
          >
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Código *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={32}
                value={locCode}
                onChange={(e) => setLocCode(e.target.value.toUpperCase())}
                placeholder="CD-SP-01"
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs uppercase text-slate-900"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Nome do depósito *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={locName}
                onChange={(e) => setLocName(e.target.value)}
                placeholder="Centro de Distribuição Principal"
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                CEP de origem *
              </label>
              <input
                type="text"
                required
                minLength={8}
                maxLength={9}
                value={locPostalCode}
                onChange={(e) => setLocPostalCode(e.target.value)}
                placeholder="01001-000"
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900"
              />
            </div>

            <div className="flex items-end justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer pb-2">
                <input
                  type="checkbox"
                  checked={locDefault}
                  onChange={(e) => setLocDefault(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#6A00FF]"
                />
                <span>Padrão</span>
              </label>
              <button
                type="submit"
                disabled={isCreatingLoc}
                className="h-9 rounded-lg bg-[#6A00FF] px-4 text-xs font-semibold text-white hover:bg-[#5800D6] disabled:opacity-60 cursor-pointer"
              >
                {isCreatingLoc ? "Salvando..." : "Salvar depósito"}
              </button>
            </div>
          </form>
        )}

        {locations.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
            Nenhum depósito cadastrado até o momento.{" "}
            {isAdmin
              ? "Cadastre o primeiro depósito acima para habilitar lançamentos de entrada e ajuste."
              : "Solicite a um administrador o cadastro do primeiro depósito."}
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2.5">
            {locations.map((loc) => (
              <div
                key={loc.id}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <MapPin className="h-3.5 w-3.5 text-[#6A00FF]" aria-hidden="true" />
                <span className="font-mono font-bold text-slate-800">{loc.code}</span>
                <span className="text-slate-600">{loc.name}</span>
                {loc.postalCode && (
                  <span className="font-mono text-[11px] text-slate-500">
                    CEP {loc.postalCode.replace(/^(\d{5})(\d{3})$/, "$1-$2")}
                  </span>
                )}
                {loc.isDefault && (
                  <span className="rounded bg-[#6A00FF]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#6A00FF]">
                    Padrão
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Operações transacionais de Entrada e Ajuste */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <ArrowDownCircle className="h-5 w-5 text-emerald-600" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">
              Entrada de Estoque (Ledger Transacional)
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Executa via RPC server-only conectada a <code>private.stock_entry</code> com bloqueio
            idempotente.
          </p>

          <form onSubmit={handleStockEntry} className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">SKU *</label>
              <select
                required
                value={entryVariantId}
                onChange={(e) => setEntryVariantId(e.target.value)}
                disabled={skuOptions.length === 0}
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
              >
                {skuOptions.length === 0 ? (
                  <option value="">Nenhum SKU cadastrado</option>
                ) : (
                  skuOptions.map((sku) => (
                    <option key={sku.variantId} value={sku.variantId}>
                      {sku.sku} — {sku.productName} ({sku.variantTitle})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Depósito *
                </label>
                <select
                  required
                  value={entryLocationId}
                  onChange={(e) => setEntryLocationId(e.target.value)}
                  disabled={activeLocations.length === 0}
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
                >
                  {activeLocations.length === 0 ? (
                    <option value="">Cadastre um depósito primeiro</option>
                  ) : (
                    activeLocations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.code} — {loc.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Quantidade (+) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={1000000}
                  value={entryQuantity}
                  onChange={(e) => setEntryQuantity(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tipo de referência
                </label>
                <input
                  type="text"
                  required
                  value={entryRefType}
                  onChange={(e) => setEntryRefType(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nota / Pedido compra (opcional)
                </label>
                <input
                  type="text"
                  value={entryRefId}
                  onChange={(e) => setEntryRefId(e.target.value)}
                  placeholder="NF-12345"
                  className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Motivo da entrada *
              </label>
              <input
                type="text"
                required
                minLength={3}
                value={entryReason}
                onChange={(e) => setEntryReason(e.target.value)}
                placeholder="Recebimento de fornecedor lote 01"
                className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                Chave de idempotência
              </label>
              <input
                type="text"
                required
                minLength={8}
                value={entryIdempotency}
                onChange={(e) => setEntryIdempotency(e.target.value)}
                className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-[11px] text-slate-700"
              />
            </div>

            <button
              type="submit"
              disabled={
                isSubmittingEntry || activeLocations.length === 0 || skuOptions.length === 0
              }
              className="h-9 w-full rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {isSubmittingEntry ? "Registrando entrada..." : "Registrar entrada de estoque"}
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <ArrowUpDown className="h-5 w-5 text-[#6A00FF]" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">
              Ajuste Auditável (Admin)
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Delta positivo ou negativo via <code>private.stock_adjustment</code> com justificativa
            obrigatória. Bloqueia saldo disponível negativo.
          </p>

          {!isAdmin ? (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              Seu perfil ({actorRole}) tem permissão para consultar saldos e registrar entradas,
              mas ajustes manuais são restritos ao perfil Administrador.
            </div>
          ) : (
            <form onSubmit={handleStockAdjustment} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">SKU *</label>
                <select
                  required
                  value={adjVariantId}
                  onChange={(e) => setAdjVariantId(e.target.value)}
                  disabled={skuOptions.length === 0}
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
                >
                  {skuOptions.length === 0 ? (
                    <option value="">Nenhum SKU cadastrado</option>
                  ) : (
                    skuOptions.map((sku) => (
                      <option key={sku.variantId} value={sku.variantId}>
                        {sku.sku} — {sku.productName} ({sku.variantTitle})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Depósito *
                  </label>
                  <select
                    required
                    value={adjLocationId}
                    onChange={(e) => setAdjLocationId(e.target.value)}
                    disabled={activeLocations.length === 0}
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
                  >
                    {activeLocations.length === 0 ? (
                      <option value="">Cadastre um depósito primeiro</option>
                    ) : (
                      activeLocations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.code} — {loc.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Delta (+/- diferente de 0) *
                  </label>
                  <input
                    type="number"
                    required
                    value={adjDelta}
                    onChange={(e) => setAdjDelta(e.target.value)}
                    placeholder="-2 ou +5"
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Tipo de referência
                  </label>
                  <input
                    type="text"
                    required
                    value={adjRefType}
                    onChange={(e) => setAdjRefType(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Referência (opcional)
                  </label>
                  <input
                    type="text"
                    value={adjRefId}
                    onChange={(e) => setAdjRefId(e.target.value)}
                    placeholder="INV-2026-11"
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Justificativa detalhada (mín. 5 caracteres) *
                </label>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Correção após contagem cíclica de inventário"
                  className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                  Chave de idempotência
                </label>
                <input
                  type="text"
                  required
                  minLength={8}
                  value={adjIdempotency}
                  onChange={(e) => setAdjIdempotency(e.target.value)}
                  className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-[11px] text-slate-700"
                />
              </div>

              <button
                type="submit"
                disabled={
                  isSubmittingAdj || activeLocations.length === 0 || skuOptions.length === 0
                }
                className="h-9 w-full rounded-xl bg-[#6A00FF] px-4 text-xs font-semibold text-white hover:bg-[#5800D6] disabled:opacity-50 cursor-pointer"
              >
                {isSubmittingAdj ? "Aplicando ajuste..." : "Executar ajuste auditável"}
              </button>
            </form>
          )}
        </section>
      </div>

      {/* Filtros compartilhados e saldos por SKU */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Saldos por SKU ({filteredBalances.length})
              </h3>
              <p className="text-xs text-slate-500">
                Físico, reservado e disponível calculado (<code>available_qty</code>) por depósito.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="SKU, produto ou motivo..."
                  className="h-9 w-56 rounded-lg border border-slate-300 bg-slate-50 pl-8 pr-2.5 text-xs text-slate-900"
                />
              </div>

              <select
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
              >
                <option value="">Todos os depósitos</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.code} — {loc.name}
                  </option>
                ))}
              </select>

              <select
                value={stockFilter}
                onChange={(e) =>
                  setStockFilter(
                    e.target.value as "all" | "in_stock" | "low_stock" | "out_of_stock",
                  )
                }
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
              >
                <option value="all">Todos os saldos</option>
                <option value="in_stock">Disponível (&gt; 5)</option>
                <option value="low_stock">Estoque baixo (&le; 5)</option>
                <option value="out_of_stock">Esgotado (0)</option>
              </select>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold uppercase text-slate-500">
                <th className="px-4 py-3">SKU / Produto</th>
                <th className="px-4 py-3">Depósito</th>
                <th className="px-4 py-3 text-right">Físico</th>
                <th className="px-4 py-3 text-right">Reservado</th>
                <th className="px-4 py-3 text-right">Disponível</th>
                <th className="px-4 py-3">Situação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBalances.map((row) => (
                <tr key={`${row.variantId}-${row.locationId ?? "none"}`} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/produtos/${row.productId}/editar`}
                      className="font-semibold text-slate-900 hover:text-[#6A00FF]"
                    >
                      {row.productName}
                    </Link>
                    <p className="text-[11px] text-slate-500">
                      <span className="font-mono font-semibold text-slate-700">{row.sku}</span> ·{" "}
                      {row.variantTitle}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {row.locationCode ? `${row.locationCode} — ${row.locationName}` : "Sem movimentação"}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-800">
                    {row.physicalQty}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-600">
                    {row.reservedQty}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                    {row.availableQty}
                  </td>
                  <td className="px-4 py-3">
                    {row.stockState === "out_of_stock" ? (
                      <span className="inline-flex rounded-full bg-red-100 px-2.5 py-0.5 font-semibold text-red-700">
                        Sem saldo
                      </span>
                    ) : row.stockState === "low_stock" ? (
                      <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800">
                        Estoque baixo
                      </span>
                    ) : (
                      <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-700">
                        Disponível
                      </span>
                    )}
                  </td>
                </tr>
              ))}

              {filteredBalances.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Nenhum saldo encontrado para os filtros atuais.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Histórico append-only */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Histórico Imutável de Movimentações ({filteredMovements.length})
            </h3>
            <p className="text-xs text-slate-500">
              Ledger append-only de <code>public.stock_movements</code> com rastreio antes/depois.
            </p>
          </div>
          <select
            value={movementFilter}
            onChange={(e) => setMovementFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
          >
            <option value="all">Todos os tipos</option>
            <option value="entry">Entrada</option>
            <option value="adjustment">Ajuste</option>
            <option value="reservation_commit">Baixa por reserva</option>
            <option value="late_payment_commit">Pagamento tardio</option>
            <option value="return_restock">Retorno / Devolução</option>
            <option value="loss">Perda / Avaria</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold uppercase text-slate-500">
                <th className="px-4 py-3">Data</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">Depósito</th>
                <th className="px-4 py-3 text-right">Delta</th>
                <th className="px-4 py-3 text-right">Físico</th>
                <th className="px-4 py-3">Motivo / Ref</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredMovements.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                    {new Date(m.createdAt).toLocaleString("pt-BR")}
                  </td>
                  <td className="px-4 py-3 font-semibold uppercase text-slate-700">
                    {m.movementType}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-800">{m.sku}</td>
                  <td className="px-4 py-3 text-slate-600">{m.locationCode}</td>
                  <td
                    className={`px-4 py-3 text-right font-mono font-bold ${
                      m.quantityDelta > 0 ? "text-emerald-700" : "text-red-700"
                    }`}
                  >
                    {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-600">
                    {m.physicalQtyBefore} &rarr; {m.physicalQtyAfter}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    <p>{m.reason}</p>
                    {m.referenceId && (
                      <p className="font-mono text-[11px] text-slate-500">
                        {m.referenceType}: {m.referenceId}
                      </p>
                    )}
                  </td>
                </tr>
              ))}

              {filteredMovements.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Nenhuma movimentação registrada no ledger até o momento.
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
