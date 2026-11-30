# VarejoMix V2 — Homologação, Arquitetura de Acesso, Deploy Seguro e Rollback

**Status:**
- **Migrations `0001` a `0005`:** **APLICADAS com sucesso** na HospedeAqui em `2026-11-28T22:15:37Z`–`2026-11-28T22:15:40Z` (`exit code 0`, commit base `6b43c87`). **NÃO reaplicar.**
- **Migration `0006` (`20261128000600_harden_storefront_variants_view_grants.sql`):** **APLICADA com sucesso** na HospedeAqui em `2026-11-28T22:55:20Z`–`2026-11-28T22:55:21Z` (`exit code 0`, commit base `f7bb8b0`, SHA-256 `288e1340cd2af7fbe4b4b66468121d1044c9cb29076cd82970ac762727c95ca3`). **NÃO reaplicar.**
- **Migration `0007` (`20261129000100_admin_bootstrap_rate_limit_and_audit.sql`):** **APLICADA com sucesso** na HospedeAqui em `2026-11-29T03:54:43Z` (`exit code 0`, SHA-256 `0df60846d8b6ff8bb1860e72d3ac03f08fa6c5dfd43c4667e3513e83706daf41`). **NÃO reaplicar.**
- **Migration `0008` (`20261130000100_commercial_catalog_storage_and_inventory_rpcs.sql`):** **Homologada localmente (pendente de autorização para aplicação remota na HospedeAqui).**

---

## 1. Alvo Verificado na HospedeAqui

- **Domínio API verificado:** `varejomix.ecee0f1d.vps.hospedeaqui.cloud`
- **Prefixo exclusivo do stack:** `hospedeaqui-0088dcc3-4d8d-40e3-a1a0-8eb6fe62af14`
- **Contêiner PostgreSQL alvo:** `hospedeaqui-0088dcc3-4d8d-40e3-a1a0-8eb6fe62af14-db` (`supabase/postgres:15.8.1.085`, `PostgreSQL 15.8`, banco `postgres`)
- **Contêiner REST alvo:** `hospedeaqui-0088dcc3-4d8d-40e3-a1a0-8eb6fe62af14-rest` (`PGRST_DB_SCHEMAS=public,storage,graphql_public`)
- **Regra absoluta de isolamento:** Nunca selecionar por nome genérico (`db`, `postgres`) e nunca tocar no segundo stack (`hospedeaqui-7e5dd90e-2562-4859-861f-45cb56bee95b-*`) nem nos proxies compartilhados (`hospedeaqui-proxy`, `dokploy-traefik`).

---

## 1B. Histórico Auditado de Migrations (`0001` a `0008`)

As migrations comerciais foram projetadas para execução em transação única PostgreSQL (`--single-transaction -v ON_ERROR_STOP=1`):

| Ordem | Arquivo | SHA-256 Homologado | Estado Remoto |
| :---: | :--- | :--- | :--- |
| 1 | `supabase/migrations/20261128000100_init_schemas_and_rbac.sql` | `6907f32867d68dc4771921085bc526424222b18c2627f6f64b3f5c5d41ca1fad` | **Aplicada** (`2026-11-28T22:15:40Z`, commit `6b43c87`) |
| 2 | `supabase/migrations/20261128000200_create_catalog_tables.sql` | `e9d4543e7a1833ee2b36c49c0e20a22edb449fd069396fa7a60ba40cfd3b1e33` | **Aplicada** (`2026-11-28T22:15:40Z`, commit `6b43c87`) |
| 3 | `supabase/migrations/20261128000300_create_inventory_tables.sql` | `b512bdc18b09b681fe18dfafaf6d4828dff05c08966bbbc47e9d90852084d7bc` | **Aplicada** (`2026-11-28T22:15:40Z`, commit `6b43c87`) |
| 4 | `supabase/migrations/20261128000400_rls_policies_and_views.sql` | `e1e3f575cb332fc0ecab14b508738defe8ab3d7e018ae1f9ea86a9af2d0d22b1` | **Aplicada** (`2026-11-28T22:15:40Z`, commit `6b43c87`) |
| 5 | `supabase/migrations/20261128000500_transactional_inventory_functions.sql` | `879282f2ee256b46b3957c284c986254c6278ab6fc38d63df231895b2c514975` | **Aplicada** (`2026-11-28T22:15:40Z`, commit `6b43c87`) |
| 6 | `supabase/migrations/20261128000600_harden_storefront_variants_view_grants.sql` | `288e1340cd2af7fbe4b4b66468121d1044c9cb29076cd82970ac762727c95ca3` | **Aplicada** (`2026-11-28T22:55:21Z`, commit `f7bb8b0`) |
| 7 | `supabase/migrations/20261129000100_admin_bootstrap_rate_limit_and_audit.sql` | `0df60846d8b6ff8bb1860e72d3ac03f08fa6c5dfd43c4667e3513e83706daf41` | **Aplicada** (`2026-11-29T03:54:43Z`, exit code `0`) |
| 8 | `supabase/migrations/20261130000100_commercial_catalog_storage_and_inventory_rpcs.sql` | `c80abd4dedcf640f4ca7a389f14ca54daffa441a7adbd03d9efb7ec2bf9e8ad2` | **Homologada localmente (pendente de autorização na VPS)** |

### Controle de Histórico no Banco (`supabase_migrations` vs `private.schema_migrations`)
- **Verificação real no contêiner remoto:** a tabela `supabase_migrations.schema_migrations` **não existe** (`EXISTS = false`), pois `0001` a `0005` foram executadas manualmente via `psql --single-transaction` e não pelo Supabase CLI.
- **Regras obrigatórias:**
  1. Nunca editar `0001` a `0005` retroativamente nem reaplicá-las em produção.
  2. Nunca executar `supabase db push` contra a HospedeAqui sem reconciliação prévia controlada.
  3. **Mecanismo recomendado para futuras entregas (sob autorização dedicada):** criar uma tabela interna `private.schema_migrations (version text PRIMARY KEY, filename text NOT NULL, checksum_sha256 text NOT NULL, git_commit text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now(), applied_by text NOT NULL DEFAULT current_user)` protegida no schema `private` (inacessível via PostgREST), registrando `0001`..`0005` apenas com base nos checksums auditados acima e exigindo registro atômico em todas as migrations subsequentes.

---

## 2. Backup Pré-Migration Executado e Teste de Restauração

- **Arquivo na VPS (permissão `600` em diretório `700`):**
  - `/opt/varejomix-v2/backups/varejomix_pre_m01_20261128_213135Z.dump` (`215.537` bytes)
  - `/opt/varejomix-v2/backups/varejomix_pre_m01_20261128_213135Z.dump.sha256`
- **SHA-256:** `21cd684507a53b05c01c65d639d09f70652eb7a245afc87be334aeb173f80b27`
- **Validação estrutural:** `pg_restore --list` retornou `413` entradas válidas.
- **Teste real de restauração isolada (contêiner local descartável `supabase/postgres:15.8.1.085`, banco `restore_test`):**
  - SHA-256 validado após transferência temporária fora do repositório Git; arquivo temporário e contêiner/volume descartáveis removidos ao final.
  - Em execução definitiva com `supabase_admin` exclusivamente no contêiner descartável local (`pg_restore -U supabase_admin -d restore_test --no-owner --no-acl --exit-on-error`), a restauração concluiu com **`exit code 0`**, restaurando `11` schemas não-sistema, `8` extensões, `20` tabelas em `auth`, `10` tabelas em `storage`, `0` tabelas em `public` e acesso limpo a `vault.secrets` (`0` linhas).
  - Consulte o plano completo de backup externo criptografado em [EXTERNAL-BACKUP-PLAN.md](file:///d:/Projetos%20de%20IA/VarejoMix%20V2/docs/supabase/EXTERNAL-BACKUP-PLAN.md).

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

### 5.3 Registro de Implantação da Migration `0006` (Concluída em `2026-11-28T22:55:21Z`)

- **Contêiner:** `hospedeaqui-0088dcc3-4d8d-40e3-a1a0-8eb6fe62af14-db` (`postgres`, `exit code 0`).
- **Pós-checagens confirmadas em produção:**
  - `relacl` atualizado para `postgres=arwdDxt/postgres, service_role=arwdDxt/postgres, anon=r/postgres, authenticated=r/postgres`, preservando `reloptions={security_invoker=true}`.
  - `has_table_privilege` = `false` para `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES` e `TRIGGER` para `public`, `anon`, `authenticated` e `authenticator`.
  - Teste transacional `BEGIN; ... ROLLBACK;` confirmou `SELECT` (`0`) e `insufficient_privilege` em `INSERT`/`UPDATE`/`DELETE` para `anon` e `authenticated`.
  - Borda PostgREST confirmou `GET /rest/v1/storefront_variants_v?select=id&limit=1` → `HTTP 200` (`[]`), `POST /rest/v1/storefront_variants_v` → `HTTP 401 (42501)`, `cost_cents` → `HTTP 401 (42501)` e `Accept-Profile: private` → `HTTP 406 (PGRST106)`.
  - Segundo stack (`hospedeaqui-7e5dd90e-2562-4859-861f-45cb56bee95b-*`) permaneceu intacto (`running/healthy`).

### 5.4 Registro da Migration `0007` (Aplicada em `2026-11-29T03:54:43Z`)

- **Arquivo:** [20261129000100_admin_bootstrap_rate_limit_and_audit.sql](file:///d:/Projetos%20de%20IA/VarejoMix%20V2/supabase/migrations/20261129000100_admin_bootstrap_rate_limit_and_audit.sql)
- **SHA-256:** `0df60846d8b6ff8bb1860e72d3ac03f08fa6c5dfd43c4667e3513e83706daf41`
- **Estado:** Aplicada em transação única (`exit code 0`), com bootstrap inicial concluído pelo proprietário (`admin_bootstrap_state.status = 'completed'`, `1` administrador ativo).

### 5.5 Plano de Implantação e Rollback da Migration `0008` (Aguardando Autorização)

- **Arquivo:** [20261130000100_commercial_catalog_storage_and_inventory_rpcs.sql](file:///d:/Projetos%20de%20IA/VarejoMix%20V2/supabase/migrations/20261130000100_commercial_catalog_storage_and_inventory_rpcs.sql)
- **SHA-256:** `c80abd4dedcf640f4ca7a389f14ca54daffa441a7adbd03d9efb7ec2bf9e8ad2`
1. **Backup obrigatório pré-0008 (somente após autorização):** gerar dump `pg_dump -Fc` em `/opt/varejomix-v2/backups/varejomix_pre_m08_<UTC>.dump` (`chmod 600`) com checksum `.sha256` e validação `pg_restore --list`.
2. **Comando de aplicação atômica (somente após aprovação explícita):**
   ```bash
   cat supabase/migrations/20261130000100_commercial_catalog_storage_and_inventory_rpcs.sql \
   | ssh -o BatchMode=yes -T thinkpadstore-vps \
     "tr -d '\r' | docker exec -i hospedeaqui-0088dcc3-4d8d-40e3-a1a0-8eb6fe62af14-db psql -U postgres -d postgres --single-transaction -v ON_ERROR_STOP=1"
   ```
3. **Pós-checagem:** confirmar colunas extras (`categories.icon_name/seo_*`, `brands.description/website_url/seo_*`, `products.tags/canonical_url/version`), triggers `trg_categories_prevent_cycle` e `trg_products_bump_version`, índice `uq_product_variants_product_attributes`, bucket `storage.buckets` (`id = 'catalog-media'`, `public = true`, limite 5 MB; `storage.objects` permanece intacto sob ownership `supabase_storage_admin` com RLS ativa e zero policies de escrita), e as 3 RPCs `public.admin_create_inventory_location(text, text, text, boolean, boolean, uuid)`, `public.admin_stock_entry`, `public.admin_stock_adjustment` com `EXECUTE` exclusivo de `service_role`.
4. **Contingência / Rollback pós-commit:** antes de dados dependentes em produção, reversível via `DROP FUNCTION` nas 3 RPCs `admin_*`, `DROP INDEX IF EXISTS uq_product_variants_product_attributes`, `DROP TRIGGER` / `DROP FUNCTION` em `private.prevent_category_cycle()` e `private.bump_product_version()`, e remoção das colunas adicionadas.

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
