import { ArrowRight } from "lucide-react";
import { HOME_ASSETS } from "@/config/home-assets";
import { Container } from "@/components/ui/Container";

export function HeroSection() {
  return (
    <section aria-label="Destaque principal" className="pt-4 pb-3">
      <Container>
        <div
          className="relative overflow-hidden rounded-[14px] flex flex-col justify-start aspect-[750/960] max-h-[540px] sm:aspect-auto sm:max-h-none sm:min-h-[340px] lg:min-h-[385px] xl:min-h-[410px] sm:flex-row sm:items-center"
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
              width={1920}
              height={640}
              loading="eager"
              decoding="sync"
              fetchPriority="high"
              className="h-full w-full object-cover object-bottom sm:object-right"
            />
          </picture>

          {/* Gradiente de proteção para legibilidade do texto sobre o banner */}
          <div
            className="absolute inset-0 bg-gradient-to-b from-[#25104A]/45 via-transparent to-transparent sm:bg-gradient-to-r sm:from-[#25104A]/90 sm:via-[#25104A]/45 sm:to-transparent"
            aria-hidden="true"
          />

          <div className="relative z-10 w-full px-5 pt-7 pb-6 sm:px-10 sm:py-10 lg:px-14 lg:py-12">
            <div className="max-w-lg">
              <h1 className="font-display text-[28px] sm:text-4xl lg:text-[42px] font-extrabold leading-[1.12] tracking-tight text-white">
                Tudo o que você precisa em um{" "}
                <span className="text-[#FF7A00]">só lugar!</span>
              </h1>
              <p className="mt-3 sm:mt-3.5 max-w-md text-sm sm:text-base text-white/90 leading-relaxed">
                Utilidades, casa, cozinha, eletrônicos, beleza, pet e muito mais.
              </p>
              <div className="mt-5 sm:mt-6">
                <a
                  href="#categorias"
                  className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[#FF7A00] px-6 py-3 text-sm sm:text-base font-bold text-white shadow-md hover:bg-[#e56d00] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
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
