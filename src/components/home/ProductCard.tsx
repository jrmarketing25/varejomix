import Image from "next/image";
import Link from "next/link";
import { Heart, Package, ShoppingCart, Star } from "lucide-react";
import { formatBrlFromCents } from "@/lib/format";
import type { HomeProductCard } from "@/types/catalog";

interface ProductCardProps {
  product: HomeProductCard;
  layout?: "vertical" | "horizontal";
}

const BADGE_CLASSES: Record<"purple" | "orange" | "danger", string> = {
  purple: "bg-[#6A00FF] text-white",
  orange: "bg-[#FF7A00] text-white",
  danger: "bg-[#E11D48] text-white",
};

export function ProductCard({
  product,
  layout = "vertical",
}: ProductCardProps) {
  const formattedPrice = formatBrlFromCents(product.priceInCents);
  const formattedCompareAt =
    product.compareAtPriceInCents && product.compareAtPriceInCents > product.priceInCents
      ? formatBrlFromCents(product.compareAtPriceInCents)
      : null;

  if (layout === "horizontal") {
    return (
      <article className="flex items-center gap-3.5 rounded-[14px] border border-[#ECEDF4] bg-white p-3.5 shadow-[0_2px_10px_rgba(11,15,45,0.03)] hover:border-[#6A00FF]/35 transition-colors">
        <Link
          href={`/produto/${product.slug}`}
          className="relative h-24 w-24 shrink-0 overflow-hidden rounded-[10px] bg-[#F5F6FA]"
        >
          {product.imageUrl ? (
            <Image
              src={product.imageUrl}
              alt={product.name}
              fill
              sizes="96px"
              loading="lazy"
              className="object-contain p-1.5"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[#9AA1B9]">
              <Package className="h-7 w-7" aria-hidden="true" />
            </div>
          )}
        </Link>
        <div className="flex min-w-0 flex-1 flex-col justify-between">
          <h3 className="text-xs sm:text-sm font-semibold text-[#0B0F2D] line-clamp-2 leading-snug">
            <Link href={`/produto/${product.slug}`} className="hover:text-[#6A00FF]">
              {product.name}
            </Link>
          </h3>
          {formattedCompareAt && (
            <div className="mt-1.5 flex items-center gap-1.5">
              <span className="text-[11px] text-[#646B84] line-through">
                {formattedCompareAt}
              </span>
              {product.discountPercent ? (
                <span className="rounded bg-[#E11D48] px-1.5 py-0.5 text-[10px] font-bold text-white">
                  -{product.discountPercent}%
                </span>
              ) : null}
            </div>
          )}
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="font-display text-base font-extrabold text-[#0B0F2D]">
              {formattedPrice}
            </span>
            <Link
              href={`/produto/${product.slug}`}
              aria-label={`Ver ${product.name}`}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[#6A00FF] text-white hover:bg-[#5800D6] transition-colors"
            >
              <ShoppingCart className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="relative flex flex-col justify-between rounded-[14px] border border-[#ECEDF4] bg-white p-4 shadow-[0_2px_10px_rgba(11,15,45,0.03)] hover:border-[#6A00FF]/35 transition-colors">
      <div className="flex items-start justify-between gap-2 min-h-6">
        {product.badge ? (
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${BADGE_CLASSES[product.badge.variant]}`}
          >
            {product.badge.label}
          </span>
        ) : (
          <span />
        )}
        <span
          aria-hidden="true"
          className="text-[#59607A] inline-flex h-7 w-7 items-center justify-center rounded-full"
        >
          <Heart className="h-4 w-4" />
        </span>
      </div>

      <Link
        href={`/produto/${product.slug}`}
        className="relative my-3 block h-40 w-full overflow-hidden rounded-[10px] bg-[#F5F6FA]"
      >
        {product.imageUrl ? (
          <Image
            src={product.imageUrl}
            alt={product.name}
            fill
            sizes="(min-width: 1024px) 18vw, (min-width: 640px) 30vw, 85vw"
            loading="lazy"
            className="object-contain p-2"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[#9AA1B9]">
            <Package className="h-10 w-10" aria-hidden="true" />
          </div>
        )}
      </Link>

      <div>
        {product.ratingAverage ? (
          <div className="mb-1.5 flex items-center gap-1 text-xs text-[#59607A]">
            <Star
              className="h-3.5 w-3.5 fill-[#FF7A00] text-[#FF7A00]"
              aria-hidden="true"
            />
            <span className="font-bold text-[#0B0F2D]">
              {product.ratingAverage.toFixed(1).replace(".", ",")}
            </span>
            {product.salesCount ? (
              <span>({product.salesCount} vendas)</span>
            ) : null}
          </div>
        ) : null}

        <h3 className="text-sm font-semibold text-[#0B0F2D] line-clamp-2 min-h-[2.5rem] leading-snug">
          <Link href={`/produto/${product.slug}`} className="hover:text-[#6A00FF]">
            {product.name}
          </Link>
        </h3>

        {formattedCompareAt && (
          <div className="mt-2 flex items-center gap-1.5">
            <span className="text-xs text-[#646B84] line-through">
              {formattedCompareAt}
            </span>
            {product.discountPercent ? (
              <span className="rounded bg-[#E11D48] px-1.5 py-0.5 text-[10px] font-bold text-white">
                -{product.discountPercent}%
              </span>
            ) : null}
          </div>
        )}

        <div className="mt-2 flex items-end justify-between gap-2">
          <div>
            <p className="font-display text-lg font-extrabold text-[#0B0F2D] leading-none">
              {formattedPrice}
            </p>
            {!product.inStock && (
              <p className="mt-1 text-[11px] font-medium text-[#646B84]">
                Indisponível
              </p>
            )}
          </div>
          <Link
            href={`/produto/${product.slug}`}
            aria-label={`Ver ${product.name}`}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#6A00FF] text-white hover:bg-[#5800D6] transition-colors"
          >
            <ShoppingCart className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
