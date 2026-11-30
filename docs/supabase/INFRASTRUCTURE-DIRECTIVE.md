# VarejoMix V2 — Diretriz Definitiva de Infraestrutura

## Backend Operacional Único (HospedeAqui)
- **Instância oficial:** Supabase self-hosted da **HospedeAqui**
- **Endpoint API:** `https://varejomix.ecee0f1d.vps.hospedeaqui.cloud`
- **Contêiner PostgreSQL autorizado:** `hospedeaqui-0088dcc3-4d8d-40e3-a1a0-8eb6fe62af14-db` (`PostgreSQL 15.8`)
- **Segundo stack na VPS (NUNCA TOCAR):** `hospedeaqui-7e5dd90e-2562-4859-861f-45cb56bee95b-*`

## Regras Obrigatórias de Operação
1. Não instalar Supabase local como backend alternativo nem criar banco local para persistência operacional.
2. Utilizar exclusivamente **Auth**, **PostgreSQL**, **Storage** e **REST APIs** da instância `varejomix.ecee0f1d.vps.hospedeaqui.cloud`.
3. Todas as consultas e operações de categorias, marcas, produtos, imagens, variações, estoque, vitrine e dashboard operam diretamente contra a instância remota.
4. Trabalhar apenas com dados reais — proibido mocks, seeds fictícios ou registros sintéticos em produção.
5. Novas migrations SQL somente são aplicadas remotamente após validação prévia, backup `pg_dump -Fc` verificado e aprovação explícita das alterações estruturais.
6. Manter RLS ativo, RBAC validado via `public.admin_users`, schema `private` isolado e `SUPABASE_SERVICE_ROLE_KEY` restrita ao servidor.
7. Nunca executar testes destrutivos ou de concorrência contra dados comerciais reais nem contra a VPS de produção.
8. Preservar integralmente a homepage oficial de 13 seções (sem redesign), sem Prisma e sem alterações de DNS/domínio definitivo neste momento.
9. Identificar explicitamente a URL e o ambiente de hospedagem do Next.js antes de qualquer deploy (não assumir hospedagem na mesma VPS do Supabase; VPS atual executa apenas os dois stacks Supabase + proxies).

## Verificação Somente Leitura e Status Remoto Atual
- Comando seguro de diagnóstico remoto: `npm run verify:remote` (`scripts/verify-remote-hospedeaqui.mjs`).
- Estado atual confirmado na HospedeAqui:
  - Migrations `0001`–`0007` aplicadas (`14` tabelas em `public`, `1` administrador ativo em `public.admin_users`, bootstrap concluído).
  - Migration `0008` (`supabase/migrations/20261130000100_commercial_catalog_storage_and_inventory_rpcs.sql`, SHA-256 `c80abd4dedcf640f4ca7a389f14ca54daffa441a7adbd03d9efb7ec2bf9e8ad2`) ajustada para compatibilidade real com a HospedeAqui (`storage.buckets` sem DDL em `storage.objects` e parâmetro obrigatório `p_postal_code` em `admin_create_inventory_location`), pronta para aprovação e aplicação controlada mediante backup prévio.
