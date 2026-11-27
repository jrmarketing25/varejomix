import { ArrowRight } from "lucide-react";
import { HOME_ASSETS } from "@/config/home-assets";
import { Container } from "@/components/ui/Container";

export function SpecialCollectionsSection() {
  return (
    <section
      id="colecoes"
      aria-labelledby="heading-colecoes"
      className="py-6"
    >
      <Container>
        <h2
          id="heading-colecoes"
          className="font-display text-xl sm:text-2xl font-bold text-[#0B0F2D] mb-4"
        >
          Coleções Especiais
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {HOME_ASSETS.colecoes.map((collection) => (
            <a
              key={collection.slug}
              href={`#colecao-${collection.slug}`}
              className="group relative overflow-hidden rounded-[14px] min-h-[168px] flex flex-col justify-between bg-[#0B0F2D] p-5 text-white hover:shadow-md transition-shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]"
            >
              <picture className="absolute inset-0 h-full w-full pointer-events-none">
                <source
                  media="(min-width: 768px)"
                  srcSet={collection.desktop}
                />
                <img
                  src={collection.mobile}
                  alt={collection.title}
                  width={900}
                  height={320}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover object-right scale-[1.03] group-hover:scale-[1.08] transition-transform duration-300"
                />
              </picture>

              <div
                className="absolute inset-0 bg-gradient-to-r from-[#0B0F2D]/95 via-[#0B0F2D]/80 to-[#0B0F2D]/30"
                aria-hidden="true"
              />

              <div className="relative z-10 max-w-[75%]">
                <h3 className="font-display text-lg font-bold leading-tight text-white">
                  {collection.title}
                </h3>
                <p className="mt-1.5 text-xs text-white/85 leading-relaxed">
                  {collection.subtitle}
                </p>
              </div>

              <span className="relative z-10 mt-4 inline-flex items-center text-white/90 group-hover:translate-x-1 transition-transform">
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </a>
          ))}
        </div>
      </Container>
    </section>
  );
}
