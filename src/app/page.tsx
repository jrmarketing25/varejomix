import { BestSellersSection } from "@/components/home/BestSellersSection";
import { BenefitsStrip } from "@/components/home/BenefitsStrip";
import { DailyDealsSection } from "@/components/home/DailyDealsSection";
import { DepartmentNav } from "@/components/home/DepartmentNav";
import { DualBannersSection } from "@/components/home/DualBannersSection";
import { FeaturedCategories } from "@/components/home/FeaturedCategories";
import { FooterBenefitsStrip } from "@/components/home/FooterBenefitsStrip";
import { HeroSection } from "@/components/home/HeroSection";
import { NewsletterSection } from "@/components/home/NewsletterSection";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { SpecialCollectionsSection } from "@/components/home/SpecialCollectionsSection";
import { TopBar } from "@/components/home/TopBar";
import { getHomePageData } from "@/services/home.service";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { bestSellers, dailyDeals, dailyDealsEndsAt } = await getHomePageData();

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#0B0F2D]">
      {/* 1. Barra superior roxa */}
      <TopBar />

      {/* 2. Header branco com logo, busca, conta, favoritos e carrinho */}
      <SiteHeader />

      {/* 3. Navegação por departamentos */}
      <DepartmentNav />

      <main className="flex-1">
        {/* 4. Hero roxo-laranja */}
        <HeroSection />

        {/* 5. Faixa de quatro benefícios */}
        <BenefitsStrip />

        {/* 6. Oito categorias */}
        <FeaturedCategories />

        {/* 7. Mais Vendidos (estrutura para exatamente cinco produtos) */}
        <BestSellersSection products={bestSellers} />

        {/* 8. Dois banners Casa e Decoração / Eletrônicos */}
        <DualBannersSection />

        {/* 9. Ofertas do Dia (estrutura para quatro produtos) */}
        <DailyDealsSection deals={dailyDeals} endsAt={dailyDealsEndsAt} />

        {/* 10. Quatro banners de coleções */}
        <SpecialCollectionsSection />

        {/* 11. Newsletter roxa */}
        <NewsletterSection />

        {/* 12. Cinco benefícios finais */}
        <FooterBenefitsStrip />
      </main>

      {/* 13. Rodapé azul-noite completo */}
      <SiteFooter />
    </div>
  );
}
