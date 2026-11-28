import type {
  Brand,
  Category,
  HomeProductCard,
  Product,
  ProductImage,
  ProductVariantPublic,
} from "@/types/catalog";

export interface CatalogListFilter {
  categorySlug?: string;
  brandSlug?: string;
  search?: string;
  onlyInStock?: boolean;
  sortBy?: "featured" | "price_asc" | "price_desc" | "newest";
  page?: number;
  pageSize?: number;
}

export interface CatalogListResult {
  items: HomeProductCard[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ProductDetailDto {
  product: Product;
  category: Category;
  brand: Brand | null;
  variants: ProductVariantPublic[];
  images: ProductImage[];
}

/**
 * Contrato de serviço para futuras consultas ao catálogo real no Supabase.
 * Não conectado antes da aprovação e aplicação controlada das migrations.
 */
export interface CatalogServiceContract {
  listActiveCategories(): Promise<Category[]>;
  listPublishedProducts(filter: CatalogListFilter): Promise<CatalogListResult>;
  getPublishedProductBySlug(slug: string): Promise<ProductDetailDto | null>;
}
