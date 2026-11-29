"use client";

import { AlertCircle, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

interface AdminLoginFormProps {
  nextPath: string;
  disabled?: boolean;
}

interface LoginApiResponse {
  ok: boolean;
  message?: string;
  redirectTo?: string;
  reason?: string;
}

export function AdminLoginForm({ nextPath, disabled = false }: AdminLoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || disabled) return;

    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          email: email.trim(),
          password,
          next: nextPath,
        }),
      });

      const payload = (await response.json().catch(() => null)) as LoginApiResponse | null;

      if (!response.ok || !payload?.ok) {
        if (response.status === 403 && payload?.reason === "not_admin") {
          router.replace("/admin");
          router.refresh();
          return;
        }

        setErrorMessage(
          payload?.message ?? "Não foi possível autenticar. Verifique seus dados.",
        );
        return;
      }

      router.replace(payload.redirectTo || "/admin");
      router.refresh();
    } catch {
      setErrorMessage("Falha de conexão ao tentar autenticar. Tente novamente.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate aria-busy={isSubmitting}>
      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[10px] border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label
          htmlFor="admin-email"
          className="block text-sm font-medium text-[#0B0F2D]"
        >
          E-mail do operador
        </label>
        <div className="relative">
          <Mail
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="admin-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            disabled={disabled || isSubmitting}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="operador@suaempresa.com.br"
            className="w-full rounded-[10px] border border-slate-300 bg-white py-2.5 pr-3.5 pl-10 text-sm text-[#0B0F2D] placeholder:text-slate-400 transition-colors focus:border-[#6A00FF] focus:outline-2 focus:outline-offset-0 focus:outline-[#6A00FF]/25 disabled:bg-slate-100 disabled:text-slate-500"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="admin-password"
          className="block text-sm font-medium text-[#0B0F2D]"
        >
          Senha
        </label>
        <div className="relative">
          <Lock
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="admin-password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            disabled={disabled || isSubmitting}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Digite sua senha"
            className="w-full rounded-[10px] border border-slate-300 bg-white py-2.5 pr-11 pl-10 text-sm text-[#0B0F2D] placeholder:text-slate-400 transition-colors focus:border-[#6A00FF] focus:outline-2 focus:outline-offset-0 focus:outline-[#6A00FF]/25 disabled:bg-slate-100 disabled:text-slate-500"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            disabled={disabled || isSubmitting}
            aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
            className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1.5 text-slate-500 transition-colors hover:bg-[#F5F6FA] hover:text-[#0B0F2D] focus-visible:outline-2 focus-visible:outline-[#6A00FF]"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={disabled || isSubmitting}
        className="flex w-full items-center justify-center rounded-[10px] bg-[#6A00FF] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#5800D6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF7A00] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting ? "Validando sessão..." : "Entrar no Painel"}
      </button>
    </form>
  );
}
