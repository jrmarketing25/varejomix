import { ArrowRight } from "lucide-react";
import { HOME_ASSETS } from "@/config/home-assets";
import { Container } from "@/components/ui/Container";

const DUAL_BANNERS = [
  HOME_ASSETS.bannersDuplos.casaDecoracao,
  HOME_ASSETS.bannersDuplos.eletronicos,
];

export function DualBannersSection() {
  return (
    <section aria-label="Departamentos em destaque" className="py-5">
      <Container>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {DUAL_BANNERS.map((banner) => (
            <article
              key={banner.slug}
              className="relative overflow-hidden rounded-[14px] min-h-[210px] sm:min-h-[225px] flex items-center bg-[#25104A]"
            >
              <picture className="absolute inset-0 h-full w-full pointer-events-none">
                <source
                  media="(min-width: 768px)"
                  srcSet={banner.desktop}
                />
                <img
                  src={banner.mobile}
                  alt={banner.title}
                  className="h-full w-full object-cover object-right"
                />
              </picture>

              <div
                className="absolute inset-0 bg-gradient-to-r from-[#25104A]/95 via-[#25104A]/75 to-transparent"
                aria-hidden="true"
              />

              <div className="relative z-10 max-w-xs px-6 py-7 sm:px-8">
                <h3 className="font-display text-xl sm:text-2xl font-extrabold text-white leading-tight">
                  {banner.title}
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-white/90 leading-relaxed">
                  {banner.subtitle}
                </p>
                <div className="mt-5">
                  <a
                    href={`#categoria-${banner.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#FF7A00] px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#e56d00] transition-colors"
                  >
                    <span>{banner.ctaLabel}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </article>
          ))}
        </div>
      </Container>
    </section>
  );
}
