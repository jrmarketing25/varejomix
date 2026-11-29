"use client";

import {
  AlertCircle,
  Check,
  CheckCircle2,
  MailWarning,
  ShieldAlert,
  UserPlus,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ADMIN_ROLE_LABELS } from "@/lib/admin/rbac";
import { ADMIN_ROLES, type AdminRole } from "@/lib/admin/roles";
import {
  PASSWORD_REQUIREMENT_CHECKS,
  adminCreateOperatorSchema,
} from "@/lib/admin/security";
import type { AdminOperatorRecord } from "@/services/admin-users.service";

interface AdminUsersManagerProps {
  operators: AdminOperatorRecord[] | null;
  unavailableMessage: string | null;
}

export function AdminUsersManager({
  operators,
  unavailableMessage,
}: AdminUsersManagerProps) {
  const router = useRouter();
  const [roleDrafts, setRoleDrafts] = useState<Record<string, AdminRole>>({});
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newRole, setNewRole] = useState<AdminRole>("catalog");
  const [isCreating, setIsCreating] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  async function handleUpdateOperator(
    operator: AdminOperatorRecord,
    nextRole: AdminRole,
    nextIsActive: boolean,
  ) {
    setFeedback(null);
    setBusyUserId(operator.userId);

    try {
      const response = await fetch(`/api/admin/users/${operator.userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          role: nextRole,
          isActive: nextIsActive,
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        setFeedback({
          type: "error",
          message: payload?.message ?? "Não foi possível atualizar o operador.",
        });
        return;
      }

      setFeedback({
        type: "success",
        message: "Permissões do operador atualizadas e auditadas no servidor.",
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        message: "Falha de conexão ao atualizar operador.",
      });
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleCreateOperator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isCreating) return;

    setFeedback(null);
    const parsed = adminCreateOperatorSchema.safeParse({
      fullName,
      email,
      password,
      role: newRole,
    });
    if (!parsed.success) {
      setFeedback({
        type: "error",
        message: parsed.error.issues[0]?.message ?? "Dados do operador inválidos.",
      });
      return;
    }

    setIsCreating(true);
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(parsed.data),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        setFeedback({
          type: "error",
          message: payload?.message ?? "Não foi possível criar o operador.",
        });
        return;
      }

      setFullName("");
      setEmail("");
      setPassword("");
      setNewRole("catalog");
      setFeedback({
        type: "success",
        message: "Operador cadastrado no Supabase Auth e vinculado em public.admin_users.",
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        message: "Falha de comunicação ao cadastrar operador.",
      });
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-[14px] border border-[#FF7A00]/35 bg-[#FF7A00]/8 p-4 text-sm text-[#0B0F2D]">
        <MailWarning
          className="mt-0.5 h-5 w-5 shrink-0 text-[#B35300]"
          aria-hidden="true"
        />
        <div>
          <p className="font-semibold">
            Convites automáticos por e-mail permanecem indisponíveis
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-700">
            O SMTP transacional da instância ainda está pendente. Novos operadores são
            cadastrados com senha inicial forte definida pelo administrador e acesso
            revogado imediatamente caso desativados (`is_active = false`).
          </p>
        </div>
      </div>

      {feedback ? (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-start gap-2.5 rounded-[12px] border px-4 py-3 text-sm ${
            feedback.type === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          {feedback.type === "error" ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          ) : (
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
              aria-hidden="true"
            />
          )}
          <span>{feedback.message}</span>
        </div>
      ) : null}

      {unavailableMessage || !operators ? (
        <section className="rounded-[14px] border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="flex items-start gap-3">
            <ShieldAlert
              className="mt-0.5 h-5 w-5 shrink-0 text-[#FF7A00]"
              aria-hidden="true"
            />
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B0F2D]">
                Gestão de operadores indisponível neste ambiente
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {unavailableMessage ??
                  "É necessário habilitar credenciais privilegiadas exclusivas de servidor para consultar Auth e gerenciar operadores."}
              </p>
            </div>
          </div>
        </section>
      ) : (
        <>
          {/* Tabela Real de Operadores */}
          <section className="rounded-[14px] border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-lg font-bold text-[#0B0F2D]">
                Operadores Administrativos ({operators.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                O último administrador ativo é protegido no banco de dados contra
                desativação ou rebaixamento.
              </p>
            </div>

            {operators.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-600">
                Nenhum operador administrativo cadastrado em{" "}
                <code className="font-mono text-[#0B0F2D]">public.admin_users</code>.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-[#F5F6FA] text-xs font-semibold tracking-wider text-slate-600 uppercase">
                    <tr>
                      <th className="px-5 py-3">Operador</th>
                      <th className="px-5 py-3">Papel (RBAC)</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Criado em</th>
                      <th className="px-5 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {operators.map((op) => {
                      const selectedRole = roleDrafts[op.userId] ?? op.role;
                      const isBusy = busyUserId === op.userId;
                      const roleChanged = selectedRole !== op.role;
                      const cannotDemoteLastAdmin =
                        op.isLastActiveAdmin && selectedRole !== "admin";

                      return (
                        <tr key={op.userId} className="hover:bg-[#F5F6FA]/50">
                          <td className="px-5 py-4">
                            <p className="font-semibold text-[#0B0F2D]">
                              {op.displayName ?? "Operador sem nome"}
                              {op.isCurrentOperator ? (
                                <span className="ml-2 rounded-full bg-[#6A00FF]/10 px-2 py-0.5 text-[11px] font-semibold text-[#6A00FF]">
                                  Você
                                </span>
                              ) : null}
                            </p>
                            <p className="text-xs text-slate-500">
                              {op.email ?? op.userId}
                            </p>
                          </td>

                          <td className="px-5 py-4">
                            <select
                              aria-label={`Papel de ${op.email ?? op.userId}`}
                              disabled={isBusy}
                              value={selectedRole}
                              onChange={(e) =>
                                setRoleDrafts((prev) => ({
                                  ...prev,
                                  [op.userId]: e.target.value as AdminRole,
                                }))
                              }
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0B0F2D] focus:border-[#6A00FF] focus:outline-2 focus:outline-[#6A00FF]/25"
                            >
                              {ADMIN_ROLES.map((role) => (
                                <option key={role} value={role}>
                                  {ADMIN_ROLE_LABELS[role]} ({role})
                                </option>
                              ))}
                            </select>
                          </td>

                          <td className="px-5 py-4">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                                op.isActive
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {op.isActive ? "Ativo" : "Inativo"}
                            </span>
                          </td>

                          <td className="px-5 py-4 text-xs text-slate-600">
                            {new Date(op.createdAt).toLocaleDateString("pt-BR")}
                          </td>

                          <td className="px-5 py-4 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-2">
                              {roleChanged ? (
                                <button
                                  type="button"
                                  disabled={isBusy || cannotDemoteLastAdmin}
                                  title={
                                    cannotDemoteLastAdmin
                                      ? "Último administrador ativo protegido."
                                      : "Salvar novo papel"
                                  }
                                  onClick={() =>
                                    handleUpdateOperator(op, selectedRole, op.isActive)
                                  }
                                  className="rounded-lg bg-[#6A00FF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5800D6] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  Salvar papel
                                </button>
                              ) : null}

                              <button
                                type="button"
                                disabled={isBusy || (op.isLastActiveAdmin && op.isActive)}
                                title={
                                  op.isLastActiveAdmin && op.isActive
                                    ? "Não é possível desativar o último administrador ativo."
                                    : undefined
                                }
                                onClick={() =>
                                  handleUpdateOperator(op, op.role, !op.isActive)
                                }
                                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B0F2D] hover:bg-[#F5F6FA] disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {op.isActive ? "Desativar" : "Reativar"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Cadastro Controlado de Novo Operador */}
          <section className="rounded-[14px] border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-[#6A00FF]" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-[#0B0F2D]">
                Adicionar Novo Operador
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Cria o usuário diretamente via Supabase Auth Admin API e registra o papel
              com auditoria imutável.
            </p>

            <form
              onSubmit={handleCreateOperator}
              className="mt-5 grid gap-4 md:grid-cols-2"
              noValidate
            >
              <div>
                <label
                  htmlFor="op-name"
                  className="block text-xs font-semibold text-[#0B0F2D]"
                >
                  Nome completo
                </label>
                <input
                  id="op-name"
                  type="text"
                  required
                  disabled={isCreating}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 w-full rounded-[10px] border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B0F2D] focus:border-[#6A00FF] focus:outline-2 focus:outline-[#6A00FF]/25"
                />
              </div>

              <div>
                <label
                  htmlFor="op-email"
                  className="block text-xs font-semibold text-[#0B0F2D]"
                >
                  E-mail
                </label>
                <input
                  id="op-email"
                  type="email"
                  required
                  disabled={isCreating}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-[10px] border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B0F2D] focus:border-[#6A00FF] focus:outline-2 focus:outline-[#6A00FF]/25"
                />
              </div>

              <div>
                <label
                  htmlFor="op-role"
                  className="block text-xs font-semibold text-[#0B0F2D]"
                >
                  Papel (RBAC)
                </label>
                <select
                  id="op-role"
                  disabled={isCreating}
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as AdminRole)}
                  className="mt-1 w-full rounded-[10px] border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B0F2D] focus:border-[#6A00FF] focus:outline-2 focus:outline-[#6A00FF]/25"
                >
                  {ADMIN_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {ADMIN_ROLE_LABELS[role]} ({role})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="op-password"
                  className="block text-xs font-semibold text-[#0B0F2D]"
                >
                  Senha inicial forte
                </label>
                <input
                  id="op-password"
                  type="password"
                  required
                  disabled={isCreating}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-[10px] border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B0F2D] focus:border-[#6A00FF] focus:outline-2 focus:outline-[#6A00FF]/25"
                />
              </div>

              <div className="md:col-span-2">
                <ul className="grid gap-1.5 rounded-[10px] border border-slate-200 bg-[#F5F6FA] p-3 sm:grid-cols-3">
                  {PASSWORD_REQUIREMENT_CHECKS.map((req) => {
                    const passed = req.test(password);
                    return (
                      <li
                        key={req.id}
                        className={`flex items-center gap-1.5 text-xs ${
                          passed ? "font-medium text-emerald-700" : "text-slate-500"
                        }`}
                      >
                        <Check
                          className={`h-3.5 w-3.5 shrink-0 ${
                            passed ? "text-emerald-600" : "text-slate-300"
                          }`}
                          aria-hidden="true"
                        />
                        <span>{req.label}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={isCreating}
                  className="rounded-[10px] bg-[#6A00FF] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#5800D6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF7A00] disabled:opacity-60"
                >
                  {isCreating ? "Cadastrando operador..." : "Cadastrar Operador"}
                </button>
              </div>
            </form>
          </section>
        </>
      )}
    </div>
  );
}
