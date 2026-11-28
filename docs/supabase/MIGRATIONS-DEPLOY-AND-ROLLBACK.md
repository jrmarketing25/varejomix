# VarejoMix V2 — Plano de Aplicação de Migrations, Roles, Backup e Rollback

**Status:** Documento preparatório. Nenhuma migration foi aplicada no Supabase da HospedeAqui até o momento.

---

## 1. Schemas e Inspeção Prévia Obrigatória no Servidor

- **Schemas previstos nas migrations:**
  - `public`: tabelas de catálogo (`categories`, `brands`, `products`, `product_variants`, `product_images`), estoque (`inventory_locations`, `inventory_balances`, `stock_movements`, `stock_reservations`), RBAC (`admin_users`), função pública booleana `public.is_variant_in_stock` e view segura `public.storefront_variants_v`.
  - `private`: schema **não exposto no PostgREST** (`PGRST_DB_SCHEMAS` não deve incluir `private`), contendo triggers internos e as funções transacionais de estoque (`stock_entry`, `stock_adjustment`, `reserve_stock`, `confirm_reservation`, `cancel_reservation`, `release_expired_reservations`).
- **Schemas intocados:** `auth`, `storage`, `realtime` e demais schemas internos do Supabase.
- **Verificações pendentes antes de aplicar no servidor HospedeAqui (não inspecionadas diretamente ainda por ausência de acesso direto ao PostgreSQL):**
  1. Listar tabelas pré-existentes em `public` (`\dt public.*`) — nunca presumir banco vazio mesmo se o Studio exibir zero tabelas.
  2. Confirmar que `PGRST_DB_SCHEMAS` no contêiner `rest` do Supabase expõe `public` (e **não** expõe `private`).
  3. Confirmar os nomes exatos das roles padrão da instância (`anon`, `authenticated`, `service_role`, `authenticator`, `supabase_admin`).

---

## 2. Ordem de Aplicação das Migrations (`supabase/migrations/`)

1. `20261128000100_init_schemas_and_rbac.sql`
2. `20261128000200_create_catalog_tables.sql`
3. `20261128000300_create_inventory_tables.sql`
4. `20261128000400_rls_policies_and_views.sql`
5. `20261128000500_transactional_inventory_functions.sql`

---

## 3. Plano de Roles Administrativas e Limites de RLS

- A tabela `public.admin_users` vincula um `auth.users(id)` a um papel operacional (`admin`, `catalog`, `expedition`, `finance_fiscal`, `support`) e estado `is_active`.
- **Bloqueio de autoatribuição:** Nenhum usuário `anon` ou `authenticated` possui permissão de `INSERT`, `UPDATE` ou `DELETE` em `public.admin_users`. Novos operadores só podem ser cadastrados via servidor privilegiado ou administração controlada no PostgreSQL.
- **Limites de RLS:**
  - Roles `service_role` e `postgres` ignoram RLS (`BYPASSRLS` nativo do provedor); portanto, **toda** rota administrativa ou webhook no Next.js que use `createSupabaseAdminClient()` deve validar previamente `getVerifiedUser()` + papel em `admin_users` (ou assinatura criptográfica do provedor, no caso de webhooks).
  - Não conceder `BYPASSRLS` a nenhuma role comum.

---

## 4. Agendamento Futuro de Expiração de Reservas

- A função `private.release_expired_reservations(p_batch_limit integer DEFAULT 100)` foi preparada para liberar em lote reservas vencidas (`status = 'active' AND expires_at <= now()`) usando `FOR UPDATE SKIP LOCKED`.
- **Importante:** Nenhum scheduler/cron foi implantado no banco ou VPS nesta etapa. Na fase de checkout/jobs, um worker durável server-side (ou `pg_cron`, caso habilitado e aprovado na instância) deverá executá-la periodicamente (ex.: a cada 1 minuto) com monitoramento e logs.

---

## 5. Procedimento de Backup, Verificação de Restore e Rollback

### 5.1 Backup frio obrigatório antes de aplicar migrations
Executar na VPS HospedeAqui dentro do contêiner/rede do PostgreSQL antes de qualquer DDL:

```bash
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
pg_dump -Fc --no-owner --no-acl -d postgres -f "/backup/varejomix_pre_m01_${TIMESTAMP}.dump"
```

### 5.2 Validação de restore (sempre em instância isolada)
Testar o `.dump` em banco temporário descartável antes de considerar o backup válido (`pg_restore --list` e restauração em banco de teste).

### 5.3 Estratégia de rollback seguro
- **Não** executar restauração destrutiva automática sobre dados operacionais.
- Em caso de falha durante a janela inicial de implantação (sem dados de produção gravados), o rollback deve ser feito via migration reversa explícita revisada por DBA ou restore controlado após snapshot e parada da aplicação.
- Após entrada de dados reais de movimentação, correções de saldo devem usar exclusivamente lançamentos compensatórios (`private.stock_adjustment`), preservando a imutabilidade de `public.stock_movements`.
