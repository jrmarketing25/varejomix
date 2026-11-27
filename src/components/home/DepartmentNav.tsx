"use client";

import { useState } from "react";
import { ChevronDown, Flame, Menu } from "lucide-react";
import { HOME_ASSETS } from "@/config/home-assets";
import { Container } from "@/components/ui/Container";

export function DepartmentNav() {
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const departments = HOME_ASSETS.categorias.filter(
    (cat) => !cat.isAllCategories,
  );

  return (
    <nav
      aria-label="Navegação por departamentos"
      className="bg-white border-b border-[#ECEDF4] relative z-30"
    >
      <Container className="flex items-center justify-between gap-4 py-2.5">
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setDropdownOpen((prev) => !prev)}
            aria-expanded={dropdownOpen}
            className="inline-flex items-center gap-2 rounded-[10px] bg-[#6A00FF] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#5800d6] transition-colors cursor-pointer"
          >
            <Menu className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Todas as Categorias</span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 transition-transform ${
                dropdownOpen ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>

          {dropdownOpen && (
            <div className="absolute left-0 top-full mt-2 w-64 rounded-[14px] border border-[#E5E7F0] bg-white p-2 shadow-lg z-50">
              <ul className="space-y-0.5 text-sm">
                {departments.map((dept) => (
                  <li key={dept.slug}>
                    <a
                      href={`#categoria-${dept.slug}`}
                      onClick={() => setDropdownOpen(false)}
                      className="block rounded-lg px-3 py-2 font-medium text-[#0B0F2D] hover:bg-[#F5F6FA] hover:text-[#6A00FF] transition-colors"
                    >
                      {dept.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <ul className="hidden lg:flex items-center gap-5 xl:gap-7 text-sm font-medium text-[#0B0F2D]">
          {departments.map((dept) => (
            <li key={dept.slug} className="shrink-0">
              <a
                href={`#categoria-${dept.slug}`}
                className="hover:text-[#6A00FF] transition-colors whitespace-nowrap"
              >
                {dept.label}
              </a>
            </li>
          ))}
        </ul>

        <a
          href="#ofertas-do-dia"
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#0B0F2D] hover:text-[#FF7A00] transition-colors shrink-0 whitespace-nowrap"
        >
          <span>Mais Ofertas</span>
          <Flame className="h-4 w-4 text-[#FF7A00]" aria-hidden="true" />
        </a>
      </Container>
    </nav>
  );
}
