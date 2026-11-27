import Image from "next/image";
import { Tag } from "lucide-react";
import { HOME_ASSETS } from "@/config/home-assets";
import { Container } from "@/components/ui/Container";

export function FeaturedCategories() {
  return (
    <section
      id="categorias"
      aria-labelledby="heading-categorias"
      className="py-6"
    >
      <Container>
        <h2
          id="heading-categorias"
          className="font-display text-xl sm:text-2xl font-bold text-[#0B0F2D] mb-4"
        >
          Categorias em Destaque
        </h2>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          {HOME_ASSETS.categorias.map((category) => {
            if (category.isAllCategories) {
              return (
                <a
                  key={category.slug}
                  href="#categorias"
                  className="group flex flex-col items-center justify-center rounded-[14px] bg-[#6A00FF] p-4 text-center text-white shadow-sm hover:bg-[#5800d6] transition-colors min-h-[140px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]"
                >
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white/15">
                    <Tag className="h-6 w-6 text-white" aria-hidden="true" />
                  </div>
                  <span className="text-xs sm:text-[13px] font-semibold leading-tight">
                    {category.label}
                  </span>
                </a>
              );
            }

            return (
              <a
                key={category.slug}
                id={`categoria-${category.slug}`}
                href={`#categoria-${category.slug}`}
                className="group flex flex-col items-center justify-between rounded-[14px] border border-[#ECEDF4] bg-[#F5F6FA] p-3 text-center hover:border-[#6A00FF]/40 hover:shadow-sm transition-all min-h-[140px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[10px] bg-white/75">
                  <Image
                    src={category.image}
                    alt={category.label}
                    fill
                    sizes="(min-width: 1024px) 12vw, (min-width: 640px) 23vw, 46vw"
                    loading="lazy"
                    className="object-cover object-top origin-top scale-[1.15] group-hover:scale-[1.2] transition-transform duration-300"
                  />
                </div>
                <span className="mt-2.5 text-xs sm:text-[13px] font-semibold leading-tight text-[#0B0F2D] group-hover:text-[#6A00FF] transition-colors">
                  {category.label}
                </span>
              </a>
            );
          })}
        </div>
      </Container>
    </section>
  );
}
