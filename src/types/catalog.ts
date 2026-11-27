export interface ProductBadge {
  label: string;
  variant: "purple" | "orange" | "danger";
}

export interface HomeProductCard {
  id: string;
  slug: string;
  sku: string;
  name: string;
  imageUrl: string;
  priceInCents: number;
  compareAtPriceInCents?: number | null;
  discountPercent?: number | null;
  ratingAverage?: number | null;
  salesCount?: number | null;
  badge?: ProductBadge | null;
  inStock: boolean;
}
