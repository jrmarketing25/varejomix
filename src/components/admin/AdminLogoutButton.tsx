"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

interface AdminLogoutButtonProps {
  variant?: "menu" | "button";
  className?: string;
  label?: string;
}

export function AdminLogoutButton({
  variant = "button",
  className = "",
  label = "Sair da conta",
}: AdminLogoutButtonProps) {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);

  async function handleLogout() {
    if (isPending) return;
    setIsPending(true);
    try {
      await fetch("/api/admin/auth/logout", {
        method: "POST",
        cache: "no-store",
      });
    } finally {
      router.replace("/admin/login");
      router.refresh();
      setIsPending(false);
    }
  }

  if (variant === "menu") {
    return (
      <button
        type="button"
        onClick={handleLogout}
        disabled={isPending}
        role="menuitem"
        className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-rose-700 transition-colors hover:bg-rose-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF] disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
      >
        <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{isPending ? "Encerrando..." : label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={isPending}
      className={`inline-flex items-center justify-center gap-2 rounded-[10px] border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#0B0F2D] transition-colors hover:border-[#6A00FF]/40 hover:bg-[#F5F6FA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF] disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    >
      <LogOut className="h-4 w-4 shrink-0 text-[#6A00FF]" aria-hidden="true" />
      <span>{isPending ? "Encerrando..." : label}</span>
    </button>
  );
}
