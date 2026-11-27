import type { HomeProductCard } from "./catalog";

export interface HomeCategoryItem {
  slug: string;
  label: string;
  image: string;
  isAllCategories: boolean;
}

export interface HomeDualBanner {
  slug: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  desktop: string;
  mobile: string;
}

export interface HomeCollectionBanner {
  slug: string;
  title: string;
  subtitle: string;
  desktop: string;
  mobile: string;
}

export interface HomeBenefitItem {
  id: string;
  title: string;
  subtitle: string;
  iconSrc: string;
}

export interface HomePageData {
  bestSellers: HomeProductCard[];
  dailyDeals: HomeProductCard[];
  dailyDealsEndsAt: string | null;
}
