# VarejoMix V2 — Homologação, Arquitetura de Acesso, Deploy Seguro e Rollback

**Status:** Pré-requisitos concluídos (homologação PG `15.8.1.085`, atomicidade em transação única e backup pré-migration realizados). **Nenhuma migration ou DDL foi aplicada na HospedeAqui até o momento.**

---

## 1. Alvo Verificado na HospedeAqui

- **Domínio API verificado:** `varejomix.ecee0f1d.vps.hospedeaqui.cloud`
- **Prefixo exclusivo do stack:** `hospedeaqui-0088dcc3-4d8d-40e3-a1a0-8eb6fe62af14`
- **Contêiner PostgreSQL alvo:** `hospedeaqui-0088dcc3-4d8d-40e3-a1a0-8eb6fe62af14-db` (`supabase/postgres:15.8.1.085`, `PostgreSQL 15.8`)
- **Contêiner REST alvo:** `hospedeaqui-0088dcc3-4d8d-40e3-a1a0-8eb6fe62af14-rest` (`PGRST_DB_SCHEMAS=public,storage,graphql_public`)
- **Regra absoluta de isolamento:** Nunca selecionar por nome genérico (`db`, `postgres`) e nunca tocar no segundo stack (`hospedeaqui-7e5dd90e-2562-4859-861f-45cb56bee95b-*`) nem nos proxies compartilhados (`hospedeaqui-proxy`, `dokploy-traefik`).

---

## 2. Backup Pré-Migration Executado e Teste de Restauração

- **Arquivo na VPS (permissão `600` em diretório `700`):**
  - `/opt/varejomix-v2/backups/varejomix_pre_m01_20261128_213135Z.dump` (`215.537` bytes)
  - `/opt/varejomix-v2/backups/varejomix_pre_m01_20261128_213135Z.dump.sha256`
- **SHA-256:** `21cd684507a53b05c01c65d639d09f70652eb7a245afc87be334aeb173f80b27`
- **Validação estrutural:** `pg_restore --list` retornou `413` entradas válidas.
- **Teste real de restauração isolada (contêiner local descartável `supabase/postgres:15.8.1.085`, banco `restore_test`):**
  - SHA-256 validado após transferência temporária fora do repositório Git; arquivo temporário e contêiner/volume descartáveis removidos ao final.
  - Restaurados com sucesso `15` schemas (`auth`, `storage`, `public`, `extensions`, `vault`, etc.), `8` extensões, `20` tabelas em `auth` e `10` tabelas em `storage`.
  - **Observação técnica registrada:** ao restaurar o dump completo usando `postgres` (`rolsuper = f`), o `pg_restore` reportou `2` erros esperados de privilégio (`SET log_min_messages` e `vault.secrets`, pertencentes a `supabase_admin`). Para restauração completa incluindo `vault.secrets`, usar `supabase_admin` ou restaurar apenas os schemas de aplicação.

---

## 3. Estratégia de Acesso do Backend às Funções em `private`

- O endpoint REST/RPC do Supabase (`supabase.rpc(...)`) só acessa schemas listados em `PGRST_DB_SCHEMAS` (`public`, `storage`, `graphql_public`). O schema `private` **não** deve ser exposto (já confirmado `HTTP 406 PGRST106`).
- **Leituras públicas de catálogo:** `createPublicSupabaseClient()` / `createServerSupabaseClient()` via Data API em `public` (`categories`, `brands`, `products`, `product_variants` sem `cost_cents`, `product_images`, `storefront_variants_v`).
- **Operações transacionais críticas (`private.*`) e admin server-side:** Pool PostgreSQL server-side (`pg`) na rede privada Docker usando a role dedicada `varejomix_runtime` (sem `SUPERUSER`, sem `BYPASSRLS`, sem DDL, `USAGE` em `private` e `EXECUTE` restrito às 6 funções de estoque + `private.has_admin_role`), sempre após validação de identidade (`getVerifiedUser()` + `admin_users`) ou validação criptográfica + reconciliação de webhook Mercado Pago.

---

## 4. Matriz de Autorização por Role

| Objeto / Operação | `anon` | `authenticated` | `varejomix_runtime` (futura) | `service_role` | `postgres` |
|---|---|---|---|---|---|
| `categories`, `brands`, `products`, `product_images` (`SELECT`) | Somente publicados/ativos (RLS) | Somente publicados/ativos (RLS) | Leitura controlada | Bypass RLS | Owner |
| `product_variants` (`SELECT` exceto `cost_cents`) | Somente vendáveis (RLS) | Somente vendáveis (RLS) | Leitura | Bypass RLS | Owner |
| `product_variants.cost_cents` | **Negado** | **Negado** | Backend autorizado | Bypass RLS | Owner |
| `storefront_variants_v` (`SELECT`) | Sim (`security_invoker`) | Sim (`security_invoker`) | Sim | Sim | Sim |
| `inventory_locations`, `inventory_balances`, `stock_reservations` | **Negado** | **Negado** | Via `private.*` | Bypass RLS | Owner |
| `stock_movements` (`INSERT`) | **Negado** | **Negado** | Via `private.*` | Bypass RLS | Owner |
| `stock_movements` (`UPDATE` / `DELETE` / `TRUNCATE`) | **Bloqueado** | **Bloqueado** | **Bloqueado** | **Bloqueado** | **Bloqueado** |
| `admin_users` (`SELECT`) | **Negado** | Apenas próprio registro ativo | Leitura / validação | Bypass RLS | Owner |
| `admin_users` (`INSERT` / `UPDATE` / `DELETE`) | **Negado** | **Negado** | Fluxo admin server-side | Bypass RLS | Owner |
| Schema `private` e funções `private.*` | **Negado** | **Negado** | `USAGE` + `EXECUTE` | `USAGE` + `EXECUTE` | Owner |

---

## 5. Roteiro Exato de Aplicação Atômica (Quando Autorizada)

Como o `pg_default_acl` da instância concede acesso automático a `anon` e `authenticated` sobre objetos recém-criados em `public`, as 5 migrations **devem** ser aplicadas em **uma única transação PostgreSQL** (`--single-transaction`), eliminando qualquer janela de exposição intermediária:

### 5.1 Comando transacional único homologado (sem credenciais)
```bash
cat supabase/migrations/20261128000100_init_schemas_and_rbac.sql \
    supabase/migrations/20261128000200_create_catalog_tables.sql \
    supabase/migrations/20261128000300_create_inventory_tables.sql \
    supabase/migrations/20261128000400_rls_policies_and_views.sql \
    supabase/migrations/20261128000500_transactional_inventory_functions.sql \
| docker exec -i hospedeaqui-0088dcc3-4d8d-40e3-a1a0-8eb6fe62af14-db \
  psql -U postgres -d postgres --single-transaction -v ON_ERROR_STOP=1
```

### 5.2 Verificações obrigatórias após `COMMIT`
```sql
-- 1. Confirmar 10 tabelas com RLS habilitada
SELECT tablename, rowsecurity
FROM pg_catalog.pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 2. Confirmar trigger statement-level de imutabilidade (tgtype = 58)
SELECT tgname, tgtype
FROM pg_catalog.pg_trigger
WHERE tgrelid = 'public.stock_movements'::regclass AND NOT tgisinternal;

-- 3. Confirmar search_path=pg_catalog nas funções críticas
SELECT n.nspname, p.proname, p.prosecdef, p.proconfig
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'private' OR p.proname = 'is_variant_in_stock'
ORDER BY 1, 2;

-- 4. Testar isolamento de grants sem modificar dados (BEGIN; ... ROLLBACK;)
BEGIN;
SET LOCAL ROLE anon;
SELECT count(*) FROM public.storefront_variants_v;
-- Esperar permission denied para cost_cents, inventory_balances e private.*
RESET ROLE;
ROLLBACK;
```
E na borda HTTP externa (PostgREST):
- Confirmar `GET https://varejomix.ecee0f1d.vps.hospedeaqui.cloud/rest/v1/` com header `Accept-Profile: private` continua retornando `HTTP 406 (PGRST106)`.
- Confirmar `GET .../rest/v1/inventory_balances` e `.../rest/v1/stock_movements` retornam bloqueio (`401`/`403`/`404`).

---

## 6. Condições de Aborto, Contingência e Cuidados com VPS 4 GB

### 6.1 Condições de aborto imediato
- Qualquer divergência de domínio/contêiner ou presença inesperada de tabelas em `public`.
- Qualquer erro SQL durante `--single-transaction` (o PostgreSQL executará `ROLLBACK` automático integral — nenhuma tabela ou schema parcial permanecerá criado).
- RAM disponível cair abaixo de `400 MiB` ou erro de saúde no contêiner `...-db` antes da execução.

### 6.2 Contingência após `COMMIT`
- **Sem restore destrutivo automático.**
- Antes de dados comerciais reais: reverter com migration de rollback explícita revisada por DBA.
- Após entrada de dados/movimentações reais: corrigir saldos exclusivamente via `private.stock_adjustment` (preservando `public.stock_movements` append-only).

### 6.3 Cuidados com a VPS Cloud 4G (`3.9 GiB` RAM / swap 70%)
- **Proibido** executar `npm run build` dentro desta VPS.
- Não reiniciar contêineres do segundo stack (`hospedeaqui-7e5dd90e-...`) nem proxies compartilhados.
- Caso o Next.js venha a rodar na mesma VPS temporariamente, usar somente build pré-gerado (`standalone`) com limite rígido de memória (`mem_limit`), ou preferir upgrade para 8 GB / servidor dedicado para a loja.

### 6.4 Estratégia de backup externo criptografado
- Dump diário (`pg_dump -Fc`) + checksum SHA-256 + criptografia (`age`/`gpg`) + envio para object storage externo isolado com versionamento (retenção mínima 30 dias) e ensaios mensais de restauração.
