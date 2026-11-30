import { getPublicHomeCatalogData } from "@/services/catalog-public.service";
import type { HomePageData } from "@/types/home";

/**
 * Consulta os destaques publicados na vitrine diretamente do Supabase público (storefront_variants_v).
 * Retorna listas vazias de forma honesta quando não houver produtos publicados no banco.
 */
export async function getHomePageData(): Promise<HomePageData> {
  try {
    return await getPublicHomeCatalogData();
  } catch {
    return {
      bestSellers: [],
      dailyDeals: [],
      dailyDealsEndsAt: null,
    };
  }
}
