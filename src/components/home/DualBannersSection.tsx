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
              className="relative overflow-hidden rounded-[14px] min-h-[320px] sm:min-h-[350px] md:min-h-[215px] lg:min-h-[230px] flex items-start pt-5 pb-44 sm:pb-48 md:items-center md:py-7 bg-[#25104A]"
            >
              <picture className="absolute inset-0 h-full w-full pointer-events-none">
                <source
                  media="(min-width: 768px)"
                  srcSet={banner.desktop}
                />
                <img
                  src={banner.mobile}
                  alt={banner.title}
                  width={1200}
                  height={320}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover object-bottom md:object-right"
                />
              </picture>

              <div
                className="absolute inset-0 bg-gradient-to-b from-[#25104A]/45 via-transparent to-transparent md:bg-gradient-to-r md:from-[#25104A]/90 md:via-[#25104A]/55 md:to-transparent"
                aria-hidden="true"
              />

              <div className="relative z-10 max-w-xs px-6 md:px-8">
                <h3 className="font-display text-xl sm:text-2xl font-extrabold text-white leading-tight">
                  {banner.title}
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-white/90 leading-relaxed">
                  {banner.subtitle}
                </p>
                <div className="mt-4 md:mt-5">
                  <a
                    href={`#categoria-${banner.slug}`}
                    className="inline-flex min-h-11 md:min-h-10 items-center gap-1.5 rounded-[10px] bg-[#FF7A00] px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#e56d00] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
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
