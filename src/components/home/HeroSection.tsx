import { ArrowRight } from "lucide-react";
import { HOME_ASSETS } from "@/config/home-assets";
import { Container } from "@/components/ui/Container";

export function HeroSection() {
  return (
    <section aria-label="Destaque principal" className="pt-4 pb-3">
      <Container>
        <div
          className="relative overflow-hidden rounded-[14px] min-h-[420px] sm:min-h-[380px] lg:min-h-[400px] flex items-center"
          style={{ background: "var(--vm-gradient-hero)" }}
        >
          <picture className="absolute inset-0 h-full w-full pointer-events-none">
            <source
              media="(min-width: 1024px)"
              srcSet={HOME_ASSETS.hero.desktop}
            />
            <source
              media="(min-width: 640px)"
              srcSet={HOME_ASSETS.hero.tablet}
            />
            <img
              src={HOME_ASSETS.hero.mobile}
              alt="Seleção de produtos de utilidades, cozinha, casa e eletrônicos VarejoMix"
              className="h-full w-full object-cover object-right sm:object-center"
            />
          </picture>

          {/* Gradiente de proteção para legibilidade do texto sobre o banner */}
          <div
            className="absolute inset-0 bg-gradient-to-b from-[#25104A]/95 via-[#25104A]/70 to-[#25104A]/20 sm:bg-gradient-to-r sm:from-[#25104A]/95 sm:via-[#25104A]/65 sm:to-transparent"
            aria-hidden="true"
          />

          <div className="relative z-10 w-full px-6 py-8 sm:px-10 sm:py-10 lg:px-14 lg:py-12">
            <div className="max-w-lg">
              <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-extrabold leading-[1.12] tracking-tight text-white">
                Tudo o que você precisa em um{" "}
                <span className="text-[#FF7A00]">só lugar!</span>
              </h1>
              <p className="mt-3.5 max-w-md text-sm sm:text-base text-white/90 leading-relaxed">
                Utilidades, casa, cozinha, eletrônicos, beleza, pet e muito mais.
              </p>
              <div className="mt-6">
                <a
                  href="#categorias"
                  className="inline-flex items-center gap-2 rounded-[10px] bg-[#FF7A00] px-6 py-3 text-sm sm:text-base font-bold text-white shadow-md hover:bg-[#e56d00] transition-colors"
                >
                  <span>Comprar agora</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
