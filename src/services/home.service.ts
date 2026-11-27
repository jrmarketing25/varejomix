import type { HomePageData } from "@/types/home";

/**
 * Fonte inicial da homepage sem conexão remota ativa.
 * Os arrays permanecem vazios até a integração real com o catálogo no Supabase.
 */
export async function getHomePageData(): Promise<HomePageData> {
  return {
    bestSellers: [],
    dailyDeals: [],
    dailyDealsEndsAt: null,
  };
}
