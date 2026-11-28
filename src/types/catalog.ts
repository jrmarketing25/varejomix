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

export type ProductStatus = "draft" | "published" | "archived";

export type AdminRole =
  | "admin"
  | "catalog"
  | "expedition"
  | "finance_fiscal"
  | "support";

export interface AdminUser {
  userId: string;
  role: AdminRole;
  isActive: boolean;
  grantedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  description: string | null;
  imagePath: string | null;
  isActive: boolean;
  sortOrder: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Brand {
  id: string;
  name: string;
  slug: string;
  logoPath: string | null;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  categoryId: string;
  brandId: string | null;
  name: string;
  slug: string;
  shortDescription: string | null;
  description: string | null;
  status: ProductStatus;
  isBestSeller: boolean;
  isDailyDeal: boolean;
  dailyDealEndsAt: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductVariantPublic {
  id: string;
  productId: string;
  sku: string;
  gtin: string | null;
  title: string;
  attributes: Record<string, string | number | boolean>;
  priceCents: number;
  promoPriceCents: number | null;
  effectivePriceCents: number;
  weightGrams: number;
  heightCm: number;
  widthCm: number;
  lengthCm: number;
  inStock: boolean;
}

export interface ProductVariantAdmin extends ProductVariantPublic {
  costCents: number | null;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductImage {
  id: string;
  productId: string;
  variantId: string | null;
  storagePath: string;
  altText: string;
  position: number;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryLocation {
  id: string;
  code: string;
  name: string;
  postalCode: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryBalance {
  id: string;
  variantId: string;
  locationId: string;
  physicalQty: number;
  reservedQty: number;
  availableQty: number;
  updatedAt: string;
}

export type StockMovementType =
  | "entry"
  | "adjustment"
  | "reservation_commit"
  | "late_payment_commit"
  | "return_restock"
  | "loss";

export interface StockMovement {
  id: string;
  variantId: string;
  locationId: string;
  movementType: StockMovementType;
  quantityDelta: number;
  physicalQtyBefore: number;
  physicalQtyAfter: number;
  referenceType: string;
  referenceId: string | null;
  idempotencyKey: string | null;
  reason: string;
  actorUserId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export type StockReservationStatus =
  | "active"
  | "confirmed"
  | "cancelled"
  | "expired"
  | "expired_payment_conflict";

export interface StockReservation {
  id: string;
  variantId: string;
  locationId: string;
  quantity: number;
  status: StockReservationStatus;
  expiresAt: string;
  referenceType: string;
  referenceId: string;
  idempotencyKey: string;
  actorUserId: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  expiredAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}
