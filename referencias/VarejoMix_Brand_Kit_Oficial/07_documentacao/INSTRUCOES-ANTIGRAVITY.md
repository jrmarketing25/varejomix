# Instruções para o Antigravity / Gemini 3.8 Flash

Leia primeiro `07_documentacao/GUIA-IDENTIDADE.md` e o print em `06_referencias_aprovadas/homepage-ORIGINAL-APROVADA-NAO-ALTERAR.png`.

### Instrução obrigatória
A identidade e o layout da VarejoMix **já foram aprovados**. A imagem da homepage é a fonte de verdade. NÃO redesenhe, NÃO altere a paleta, NÃO reorganize seções, NÃO acrescente uma linha de produtos, NÃO mude a navegação e NÃO crie componentes cosméticos sem funcionalidade real.

### Ordem de trabalho (futura — não iniciar sem pedido)
1. Reproduzir estrutura da homepage aprovada pixel-faithful, desktop e mobile.
2. Usar SVGs oficiais do diretório `01_logo/` e ícones do diretório `02_simbolo/`.
3. Importar os tokens de `05_design_system/tokens.css`.
4. Construir componentes de produto, navegação, busca e carrinho com estados e dados reais.
5. Conectar backend/estoque, pagamento Mercado Pago e frete Melhor Envio sob critérios de segurança.
6. Testar fluxos completos, webhooks, idempotência, erro de pagamento, indisponibilidade de frete e concorrência de estoque.

Em caso de conflito entre proposta nova e print aprovado, **o print vence**; peça aprovação antes de modificar.
