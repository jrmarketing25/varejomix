"use client";

import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  PASSWORD_REQUIREMENT_CHECKS,
  adminBootstrapSchema,
} from "@/lib/admin/security";

interface BootstrapApiResponse {
  ok: boolean;
  message?: string;
  redirectTo?: string;
}

export function AdminBootstrapForm() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [bootstrapSecret, setBootstrapSecret] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setErrorMessage(null);
    setSuccessMessage(null);

    const parsed = adminBootstrapSchema.safeParse({
      fullName,
      email,
      password,
      confirmPassword,
      bootstrapSecret,
    });

    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ?? "Verifique os campos preenchidos.",
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/admin/auth/bootstrap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(parsed.data),
      });

      const payload = (await response
        .json()
        .catch(() => null)) as BootstrapApiResponse | null;

      if (!response.ok || !payload?.ok) {
        setErrorMessage(
          payload?.message ??
            "Não foi possível concluir o cadastro inicial administrativo.",
        );
        return;
      }

      setSuccessMessage("Administrador inicial cadastrado com sucesso. Redirecionando...");
      setPassword("");
      setConfirmPassword("");
      setBootstrapSecret("");
      router.replace(payload.redirectTo || "/admin");
      router.refresh();
    } catch {
      setErrorMessage("Falha de comunicação ao enviar o cadastro inicial.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4"
      noValidate
      aria-busy={isSubmitting}
    >
      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[10px] border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {successMessage ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[10px] border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-900"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
            aria-hidden="true"
          />
          <span>{successMessage}</span>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor="bootstrap-name" className="block text-sm font-medium text-[#0B0F2D]">
          Nome completo
        </label>
        <div className="relative">
          <User
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="bootstrap-name"
            name="fullName"
            type="text"
            autoComplete="name"
            required
            disabled={isSubmitting}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nome do proprietário"
            className="w-full rounded-[10px] border border-slate-300 bg-white py-2.5 pr-3.5 pl-10 text-sm text-[#0B0F2D] placeholder:text-slate-400 focus:border-[#6A00FF] focus:outline-2 focus:outline-offset-0 focus:outline-[#6A00FF]/25 disabled:bg-slate-100"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="bootstrap-email" className="block text-sm font-medium text-[#0B0F2D]">
          E-mail do proprietário
        </label>
        <div className="relative">
          <Mail
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="bootstrap-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            disabled={isSubmitting}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="proprietario@suaempresa.com.br"
            className="w-full rounded-[10px] border border-slate-300 bg-white py-2.5 pr-3.5 pl-10 text-sm text-[#0B0F2D] placeholder:text-slate-400 focus:border-[#6A00FF] focus:outline-2 focus:outline-offset-0 focus:outline-[#6A00FF]/25 disabled:bg-slate-100"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="bootstrap-password" className="block text-sm font-medium text-[#0B0F2D]">
          Senha forte
        </label>
        <div className="relative">
          <Lock
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="bootstrap-password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            required
            disabled={isSubmitting}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Crie uma senha forte"
            className="w-full rounded-[10px] border border-slate-300 bg-white py-2.5 pr-11 pl-10 text-sm text-[#0B0F2D] placeholder:text-slate-400 focus:border-[#6A00FF] focus:outline-2 focus:outline-offset-0 focus:outline-[#6A00FF]/25 disabled:bg-slate-100"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            disabled={isSubmitting}
            aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
            className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1.5 text-slate-500 hover:bg-[#F5F6FA] hover:text-[#0B0F2D] focus-visible:outline-2 focus-visible:outline-[#6A00FF]"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Indicador de requisitos de senha */}
        <ul
          aria-label="Requisitos de senha"
          className="mt-2 grid gap-1.5 rounded-[10px] border border-slate-200 bg-[#F5F6FA] p-3 sm:grid-cols-2"
        >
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

      <div className="space-y-1.5">
        <label
          htmlFor="bootstrap-confirm-password"
          className="block text-sm font-medium text-[#0B0F2D]"
        >
          Confirmar senha
        </label>
        <div className="relative">
          <Lock
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="bootstrap-confirm-password"
            name="confirmPassword"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            required
            disabled={isSubmitting}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Repita a senha"
            className="w-full rounded-[10px] border border-slate-300 bg-white py-2.5 pr-3.5 pl-10 text-sm text-[#0B0F2D] placeholder:text-slate-400 focus:border-[#6A00FF] focus:outline-2 focus:outline-offset-0 focus:outline-[#6A00FF]/25 disabled:bg-slate-100"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="bootstrap-secret"
          className="block text-sm font-medium text-[#0B0F2D]"
        >
          Chave de autorização da instalação
        </label>
        <div className="relative">
          <KeyRound
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="bootstrap-secret"
            name="bootstrapSecret"
            type={showSecret ? "text" : "password"}
            autoComplete="off"
            required
            disabled={isSubmitting}
            value={bootstrapSecret}
            onChange={(e) => setBootstrapSecret(e.target.value)}
            placeholder="Segredo único configurado no servidor"
            className="w-full rounded-[10px] border border-slate-300 bg-white py-2.5 pr-11 pl-10 text-sm text-[#0B0F2D] placeholder:text-slate-400 focus:border-[#6A00FF] focus:outline-2 focus:outline-offset-0 focus:outline-[#6A00FF]/25 disabled:bg-slate-100"
          />
          <button
            type="button"
            onClick={() => setShowSecret((prev) => !prev)}
            disabled={isSubmitting}
            aria-label={showSecret ? "Ocultar chave" : "Mostrar chave"}
            className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1.5 text-slate-500 hover:bg-[#F5F6FA] hover:text-[#0B0F2D] focus-visible:outline-2 focus-visible:outline-[#6A00FF]"
          >
            {showSecret ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="mt-2 flex w-full items-center justify-center rounded-[10px] bg-[#6A00FF] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#5800D6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF7A00] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting ? "Validando e provisionando..." : "Concluir Cadastro do Proprietário"}
      </button>
    </form>
  );
}
