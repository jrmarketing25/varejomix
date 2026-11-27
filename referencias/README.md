# VarejoMix — Assets da Home Oficial

Este ZIP foi montado com base EXCLUSIVAMENTE na homepage original aprovada pelo usuário. Não implanta código nem altera o layout.

## Instalação (Next.js App Router)
Copie `public/assets/home/` para `<projeto>/public/assets/home/` e `src/config/home-assets.ts` para `<projeto>/src/config/`.
Os URLs públicos começam em `/assets/home/`.

## Seções no layout ORIGINAL (ordem obrigatória)
1. Faixa superior / cabeçalho / busca / navegação (feito com componentes reais)
2. Banner Hero
3. Faixa de quatro benefícios
4. Categorias em destaque: 8 cartões
5. Mais Vendidos: UMA linha de 5 produtos reais (imagens provenientes do catálogo)
6. Banners duplos: Casa e Decoração / Eletrônicos
7. Ofertas do Dia: UMA linha de 4 produtos reais (contagem regressiva apenas se existir promoção válida)
8. Coleções Especiais: 4 banners
9. Newsletter: formulário real com consentimento e backend
10. Faixa de benefícios / rodapé institucional e pagamentos

## Dimensões e nomes
Veja `src/config/home-assets.json` e `docs/MAPA-ATIVOS.md`.

## Avisos importantes sobre produção
- As fotos neste kit são RECORTES E COMPOSIÇÕES do mockup aprovado de 1024 x 1536 px, reamostrados. **Não são fotos originais de catálogo em alta resolução**. Exigem substituição posterior por fotografias licenciadas/fornecedores em alta resolução se nitidez for imprescindível em telas grandes.
- Em `*-background.webp` não foram embutidos títulos, botões, preços ou links; texto/CTA devem ser feitos em HTML para serem funcionais e responsivos. Alguns produtos nos recortes podem conter partes de elementos do mockup por serem de uma arte composta.
- As imagens `categorias/*-card.webp` são referências visuais com rótulos incorporados; para produção prefira usar `*-produto.webp` + rótulo real em HTML (evita duplicidade).
- Não inserir preços, avaliações, descontos, frete grátis, CNPJ, selos de segurança ou contagens de tempo fictícios. Dados reais devem vir do backend. Imagens de produtos do catálogo serão gerenciadas no banco/CDN e não fazem parte deste kit.
- Ícones `beneficios/*.svg` são vetores utilizáveis, e só devem representar condições comerciais realmente existentes.
- Por serem arte de referência, as fotos de produtos visíveis no mockup não comprovam autorização comercial de marcas de terceiros.

## Identidade imutável
Roxo #6A00FF, laranja #FF7A00, azul-noite #0B0F2D, superfície #F5F6FA; Poppins títulos, Inter texto. Logo original no Brand Kit anterior. Nunca reprojetar home sem nova aprovação.
