"use client";

import {
  Boxes,
  ChevronDown,
  FolderTree,
  Image as ImageIcon,
  LayoutDashboard,
  Menu,
  Package,
  Settings,
  ShoppingBag,
  Tag,
  Ticket,
  UserCog,
  Users,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { BRAND_ASSETS } from "@/config/home-assets";
import {
  ADMIN_ROLE_LABELS,
  getAdminPageMeta,
  getNavItemsForRole,
  type AdminNavIconKey,
} from "@/lib/admin/rbac";
import type { AdminIdentity } from "@/lib/admin/roles";
import { AdminLogoutButton } from "./AdminLogoutButton";

interface AdminShellProps {
  admin: AdminIdentity;
  children: ReactNode;
}

const NAV_ICONS: Record<AdminNavIconKey, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  products: Package,
  categories: FolderTree,
  brands: Tag,
  inventory: Boxes,
  orders: ShoppingBag,
  customers: Users,
  coupons: Ticket,
  banners: ImageIcon,
  operators: UserCog,
  settings: Settings,
};

function getOperatorInitials(email: string | null): string {
  if (!email) return "VM";
  const local = email.split("@")[0] ?? "VM";
  return local.slice(0, 2).toUpperCase();
}

export function AdminShell({ admin, children }: AdminShellProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const navItems = getNavItemsForRole(admin.role);
  const currentPage = getAdminPageMeta(pathname);
  const roleLabel = ADMIN_ROLE_LABELS[admin.role];
  const operatorLabel = admin.email ?? admin.userId.slice(0, 8);

  useEffect(() => {
    setMobileMenuOpen(false);
    setAccountMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen && !accountMenuOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
        setAccountMenuOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen, accountMenuOpen]);

  function renderNavList(onNavigate?: () => void) {
    return (
      <nav aria-label="Navegação administrativa" className="flex-1 space-y-1 px-3 py-4">
        {navItems.map((item) => {
          const Icon = NAV_ICONS[item.icon];
          const isActive =
            item.href === "/admin"
              ? pathname === "/admin"
              : pathname === item.href || pathname.startsWith(`${item.href}/`);

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={isActive ? "page" : undefined}
              className={`group flex items-center justify-between gap-2 rounded-[10px] px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF7A00] ${
                isActive
                  ? "bg-[#6A00FF] text-white"
                  : "text-slate-300 hover:bg-white/8 hover:text-white"
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive
                      ? "text-white"
                      : "text-slate-400 group-hover:text-white"
                  }`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </span>
              {item.phase === "planned" ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${
                    isActive
                      ? "bg-white/15 text-white"
                      : "bg-white/8 text-slate-400"
                  }`}
                >
                  Em breve
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F6FA] text-[#0B0F2D]">
      {/* Sidebar Desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-white/10 bg-[#0B0F2D] text-white lg:flex">
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <Link
            href="/admin"
            className="flex items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF7A00]"
          >
            <Image
              src={BRAND_ASSETS.logo.sobreFundoEscuro}
              alt="VarejoMix"
              width={136}
              height={34}
              className="h-7 w-auto"
              priority
            />
          </Link>
          <span className="rounded-md bg-[#6A00FF]/35 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-white uppercase">
            Admin
          </span>
        </div>

        <div className="flex-1 overflow-y-auto">{renderNavList()}</div>

        <div className="border-t border-white/10 px-4 py-3.5 text-xs text-slate-300">
          <p className="font-semibold text-white">Perfil: {roleLabel}</p>
          <p className="mt-0.5 truncate text-slate-400" title={operatorLabel}>
            {operatorLabel}
          </p>
        </div>
      </aside>

      {/* Drawer Mobile */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu administrativo">
          <div
            className="fixed inset-0 bg-[#0B0F2D]/60 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside
            id="admin-mobile-sidebar"
            className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-[#0B0F2D] text-white shadow-xl"
          >
            <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
              <Image
                src={BRAND_ASSETS.logo.sobreFundoEscuro}
                alt="VarejoMix"
                width={128}
                height={32}
                className="h-7 w-auto"
              />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fechar menu"
                className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-[#FF7A00]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {renderNavList(() => setMobileMenuOpen(false))}
            </div>

            <div className="border-t border-white/10 p-4">
              <p className="text-xs font-semibold text-white">{roleLabel}</p>
              <p className="mt-0.5 truncate text-xs text-slate-400">{operatorLabel}</p>
              <div className="mt-3">
                <AdminLogoutButton className="w-full" />
              </div>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Coluna Principal */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-expanded={mobileMenuOpen}
              aria-controls="admin-mobile-sidebar"
              aria-label="Abrir menu administrativo"
              className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-slate-200 bg-white text-[#0B0F2D] transition-colors hover:bg-[#F5F6FA] focus-visible:outline-2 focus-visible:outline-[#6A00FF] lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="min-w-0">
              <h1 className="truncate font-display text-lg font-bold text-[#0B0F2D] sm:text-xl">
                {currentPage.label}
              </h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block">
                {currentPage.description}
              </p>
            </div>
          </div>

          <div className="relative flex items-center gap-3">
            <span className="hidden rounded-full border border-[#6A00FF]/20 bg-[#6A00FF]/8 px-2.5 py-1 text-xs font-semibold text-[#6A00FF] sm:inline-flex">
              {roleLabel}
            </span>

            <button
              type="button"
              onClick={() => setAccountMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={accountMenuOpen}
              className="flex items-center gap-2.5 rounded-[10px] border border-slate-200 bg-white px-2.5 py-1.5 text-left transition-colors hover:bg-[#F5F6FA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0B0F2D] text-xs font-bold text-white">
                {getOperatorInitials(admin.email)}
              </span>
              <span className="hidden max-w-[180px] truncate text-xs font-medium text-[#0B0F2D] md:block">
                {operatorLabel}
              </span>
              <ChevronDown
                className="h-4 w-4 text-slate-500"
                aria-hidden="true"
              />
            </button>

            {accountMenuOpen ? (
              <div
                role="menu"
                aria-label="Menu da conta administrativa"
                className="absolute top-full right-0 mt-2 w-64 rounded-[12px] border border-slate-200 bg-white p-2 shadow-lg"
              >
                <div className="border-b border-slate-100 px-3 py-2.5">
                  <p className="text-xs font-semibold text-[#0B0F2D]">{roleLabel}</p>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {operatorLabel}
                  </p>
                </div>
                <div className="pt-1.5">
                  <Link
                    href="/"
                    role="menuitem"
                    className="block rounded-lg px-3 py-2 text-sm font-medium text-[#0B0F2D] transition-colors hover:bg-[#F5F6FA] focus-visible:outline-2 focus-visible:outline-[#6A00FF]"
                  >
                    Ver vitrine pública
                  </Link>
                  <AdminLogoutButton variant="menu" />
                </div>
              </div>
            ) : null}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
