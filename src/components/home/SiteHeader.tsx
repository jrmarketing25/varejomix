"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Heart, Menu, Search, ShoppingCart, User, X } from "lucide-react";
import { BRAND_ASSETS, HOME_ASSETS } from "@/config/home-assets";
import { Container } from "@/components/ui/Container";

type HeaderNotice = "search" | "account" | "favorites" | "cart" | null;

const NOTICE_MESSAGES: Record<Exclude<HeaderNotice, null>, string> = {
  search:
    "Busca de catálogo em preparação: será conectada ao banco de produtos na próxima etapa.",
  account:
    "Área do cliente (Login e Cadastro) será conectada ao Supabase Auth na próxima etapa.",
  favorites:
    "Lista de favoritos será ativada quando o catálogo e a autenticação estiverem conectados.",
  cart:
    "Carrinho persistente e checkout transparente Mercado Pago serão integrados na próxima etapa.",
};

export function SiteHeader() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeNotice, setActiveNotice] = useState<HeaderNotice>(null);

  useEffect(() => {
    if (!mobileMenuOpen && !activeNotice) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
        setActiveNotice(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen, activeNotice]);

  const toggleNotice = (notice: Exclude<HeaderNotice, null>) => {
    setActiveNotice((prev) => (prev === notice ? null : notice));
  };

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = query.trim();
    setMobileMenuOpen(false);
    setActiveNotice(null);
    router.push(trimmed ? `/produtos?q=${encodeURIComponent(trimmed)}` : "/produtos");
  };

  const departmentLinks = HOME_ASSETS.categorias.filter(
    (cat) => !cat.isAllCategories,
  );

  return (
    <header className="bg-white border-b border-[#ECEDF4] sticky top-0 z-40">
      <Container className="py-3 lg:py-4">
        <div className="flex items-center justify-between gap-3 lg:gap-6">
          {/* Mobile menu button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-departments-drawer"
            aria-label={mobileMenuOpen ? "Fechar menu" : "Abrir menu"}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[10px] border border-[#E5E7F0] text-[#0B0F2D] lg:hidden shrink-0 hover:bg-[#F5F6FA] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>

          {/* Logo oficial */}
          <Link
            href="/"
            aria-label="VarejoMix — Página inicial"
            className="shrink-0 flex items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]"
          >
            <Image
              src={BRAND_ASSETS.logo.principal}
              alt="VarejoMix"
              width={190}
              height={36}
              priority
              unoptimized
              className="h-8 sm:h-9 w-auto object-contain"
            />
          </Link>

          {/* Busca Desktop */}
          <form
            onSubmit={handleSearchSubmit}
            role="search"
            aria-label="Buscar produtos"
            className="hidden lg:flex flex-1 max-w-xl items-center rounded-[10px] bg-[#F5F6FA] border border-[#E5E7F0] focus-within:border-[#6A00FF] transition-colors overflow-hidden"
          >
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Busque por produtos, marcas ou categorias..."
              aria-label="Busque por produtos, marcas ou categorias"
              className="w-full bg-transparent px-4 py-2.5 text-sm text-[#0B0F2D] placeholder:text-[#646B84] focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Buscar"
              className="flex h-10 w-12 shrink-0 items-center justify-center bg-[#6A00FF] text-white hover:bg-[#5800d6] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>

          {/* Ações à direita */}
          <div className="flex items-center gap-1.5 sm:gap-4 lg:gap-6 shrink-0">
            <button
              type="button"
              onClick={() => toggleNotice("account")}
              className="flex min-h-11 min-w-11 sm:min-w-0 items-center justify-center gap-2 rounded-[10px] px-1.5 text-left text-[#0B0F2D] hover:text-[#6A00FF] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]"
              aria-label="Minha conta: Login ou Cadastro"
            >
              <User className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="hidden xl:flex flex-col text-xs leading-tight">
                <span className="text-[#59607A]">Olá, faça seu</span>
                <span className="font-semibold">Login ou Cadastre-se</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => toggleNotice("favorites")}
              className="hidden sm:flex min-h-11 items-center gap-1.5 rounded-[10px] px-1.5 text-sm font-medium text-[#0B0F2D] hover:text-[#6A00FF] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]"
              aria-label="Favoritos"
            >
              <Heart className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="hidden xl:inline">Favoritos</span>
            </button>

            <button
              type="button"
              onClick={() => toggleNotice("cart")}
              className="relative flex min-h-11 min-w-11 sm:min-w-0 items-center justify-center gap-1.5 rounded-[10px] px-1.5 text-sm font-medium text-[#0B0F2D] hover:text-[#6A00FF] transition-colors cursor-pointer"
              aria-label="Carrinho com 0 itens"
            >
              <div className="relative">
                <ShoppingCart className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FF7A00] px-1 text-[10px] font-bold text-white leading-none">
                  0
                </span>
              </div>
              <span className="hidden sm:inline font-semibold">Carrinho</span>
            </button>
          </div>
        </div>

        {/* Busca Mobile / Tablet */}
        <form
          onSubmit={handleSearchSubmit}
          role="search"
          aria-label="Buscar produtos no mobile"
          className="mt-3 flex lg:hidden items-center rounded-[10px] bg-[#F5F6FA] border border-[#E5E7F0] focus-within:border-[#6A00FF] transition-colors overflow-hidden"
        >
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Busque por produtos, marcas ou categorias..."
            aria-label="Busque por produtos, marcas ou categorias"
            className="w-full min-h-11 bg-transparent px-3.5 py-2 text-sm text-[#0B0F2D] placeholder:text-[#646B84] focus:outline-none"
          />
          <button
            type="submit"
            aria-label="Buscar"
            className="flex h-11 w-12 shrink-0 items-center justify-center bg-[#6A00FF] text-white hover:bg-[#5800d6] transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>

        {/* Aviso honesto de funcionalidade em preparação */}
        {activeNotice && (
          <div
            role="status"
            className="mt-3 flex items-center justify-between gap-3 rounded-[10px] border border-[#6A00FF]/20 bg-[#F5F6FA] px-3.5 py-2 text-xs text-[#0B0F2D]"
          >
            <span>{NOTICE_MESSAGES[activeNotice]}</span>
            <button
              type="button"
              onClick={() => setActiveNotice(null)}
              aria-label="Fechar aviso"
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md text-[#59607A] hover:text-[#0B0F2D] shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </Container>

      {/* Drawer Mobile */}
      {mobileMenuOpen && (
        <nav
          id="mobile-departments-drawer"
          aria-label="Menu de departamentos mobile"
          className="border-t border-[#ECEDF4] bg-white lg:hidden"
        >
          <Container className="py-3 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setActiveNotice("account");
                }}
                className="flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-[#F5F6FA] px-3 py-2 text-xs font-semibold text-[#0B0F2D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]"
              >
                <User className="h-4 w-4 text-[#6A00FF]" aria-hidden="true" />
                Entrar / Cadastrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setActiveNotice("favorites");
                }}
                className="flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-[#F5F6FA] px-3 py-2 text-xs font-semibold text-[#0B0F2D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]"
              >
                <Heart className="h-4 w-4 text-[#6A00FF]" aria-hidden="true" />
                Favoritos
              </button>
            </div>
            <div className="border-t border-[#ECEDF4] pt-2">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#59607A]">
                Departamentos
              </p>
              <ul className="grid grid-cols-1 gap-1 text-sm">
                {departmentLinks.map((dept) => (
                  <li key={dept.slug}>
                    <a
                      href={`#categoria-${dept.slug}`}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex min-h-11 items-center rounded-lg px-2.5 py-2 font-medium text-[#0B0F2D] hover:bg-[#F5F6FA] hover:text-[#6A00FF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]"
                    >
                      {dept.label}
                    </a>
                  </li>
                ))}
                <li>
                  <a
                    href="#ofertas-do-dia"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-11 items-center rounded-lg px-2.5 py-2 font-semibold text-[#FF7A00] hover:bg-[#F5F6FA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]"
                  >
                    Mais Ofertas
                  </a>
                </li>
              </ul>
            </div>
          </Container>
        </nav>
      )}
    </header>
  );
}
