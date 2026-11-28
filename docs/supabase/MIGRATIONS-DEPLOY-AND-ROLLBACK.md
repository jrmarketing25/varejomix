# VarejoMix V2 — Homologação, Arquitetura de Acesso, Deploy Seguro e Rollback

**Status:** Documento operacional pré-implantação. Nenhuma migration foi aplicada na HospedeAqui até o momento.

---

## 1. Estratégia de Acesso do Backend às Funções em `private`

### 1.1 Por que `supabase.rpc()` não deve chamar as funções críticas
- O endpoint REST/RPC do Supabase (`supabase.rpc(...)`) roteia via **PostgREST**, que só expõe os schemas listados em `PGRST_DB_SCHEMAS` (ex.: `public`).
- O schema `private` **não** deve ser adicionado a `PGRST_DB_SCHEMAS`, garantindo que `stock_entry`, `stock_adjustment`, `reserve_stock`, `confirm_reservation`, `cancel_reservation`, `release_expired_reservations` e `has_admin_role` nunca fiquem acessíveis na borda HTTP pública.
- **Proibido:** mover essas funções para `public` apenas para facilitar `supabase.rpc()` ou expor `service_role` / credenciais `postgres` ao navegador.

### 1.2 Arquitetura recomendada no Next.js Server-Side
- **Catálogo público (leitura):** `createPublicSupabaseClient()` / `createServerSupabaseClient()` via Data API em `public` (`categories`, `brands`, `products`, `product_variants` sem `cost_cents`, `product_images`, `storefront_variants_v`).
- **Operações transacionais críticas (`private.*`) e admin server-side:** Conexão PostgreSQL server-side via pool dedicado (`pg`) na rede privada Docker (`postgres:5432`) utilizando uma **role dedicada de runtime (`varejomix_runtime`)** com menor privilégio:
  - `NOLOGIN`/`LOGIN` sem `SUPERUSER`, sem `CREATEDB`, sem `CREATEROLE`, sem `BYPASSRLS`.
  - Sem permissão de `DDL` e sem `UPDATE/DELETE/TRUNCATE` em `public.stock_movements`.
  - `GRANT USAGE ON SCHEMA private TO varejomix_runtime;` e `GRANT EXECUTE` apenas nas 6 funções transacionais de estoque e `private.has_admin_role`.
- **Fronteiras de autenticação e autorização antes de chamar `private.*`:**
  1. Rotas administrativas: validar identidade via `getVerifiedUser()` (`supabase.auth.getUser()` — nunca `getSession()`) e confirmar papel ativo em `public.admin_users`.
  2. Checkout / reservas: calcular preços e totais no servidor e gerar `idempotency_key` server-side.
  3. Confirmação de baixa (`private.confirm_reservation`): chamada **exclusivamente** após validação criptográfica do webhook do Mercado Pago + reconciliação contra a API do provedor (nunca por retorno ou booleano do navegador).

---

## 2. Matriz de Autorização por Role

| Objeto / Operação | `anon` | `authenticated` | `varejomix_runtime` (futura) | `service_role` | `postgres` |
|---|---|---|---|---|---|
| `categories`, `brands`, `products`, `product_images` (`SELECT`) | Somente publicados/ativos (RLS) | Somente publicados/ativos (RLS) | Leitura controlada | Bypass RLS | Dono / Admin |
| `product_variants` (`SELECT` exceto `cost_cents`) | Somente vendáveis (RLS) | Somente vendáveis (RLS) | Leitura | Bypass RLS | Dono / Admin |
| `product_variants.cost_cents` | **Negado** | **Negado** | Apenas backend autorizado | Bypass RLS | Dono / Admin |
| `storefront_variants_v` (`SELECT`) | Sim (`security_invoker`) | Sim (`security_invoker`) | Sim | Sim | Sim |
| `inventory_locations`, `inventory_balances`, `stock_reservations` | **Negado** | **Negado** | Via funções `private.*` | Bypass RLS | Dono / Admin |
| `stock_movements` (`INSERT`) | **Negado** | **Negado** | Via funções `private.*` | Bypass RLS | Dono / Admin |
| `stock_movements` (`UPDATE` / `DELETE` / `TRUNCATE`) | **Bloqueado (Trigger + REVOKE)** | **Bloqueado (Trigger + REVOKE)** | **Bloqueado (Trigger)** | **Bloqueado (Trigger + REVOKE)** | **Bloqueado (Trigger)** |
| `admin_users` (`SELECT`) | **Negado** | Apenas próprio registro ativo | Leitura / validação | Bypass RLS | Dono / Admin |
| `admin_users` (`INSERT` / `UPDATE` / `DELETE`) | **Negado** | **Negado** | Restrito a fluxo admin | Bypass RLS | Dono / Admin |
| Schema `private` e funções `private.*` | **Negado** | **Negado** | `USAGE` + `EXECUTE` explícito | `USAGE` + `EXECUTE` | Dono |

---

## 3. Plano Seguro de Implantação na HospedeAqui

### Passo 1 — Inspeção prévia somente leitura
Executar as consultas de [00-readonly-inspection-hospedeaqui.sql](file:///d:/Projetos%20de%20IA/VarejoMix%20V2/docs/supabase/00-readonly-inspection-hospedeaqui.sql) para confirmar versão real do PostgreSQL (não presumir PostgreSQL 17 sem checar remotamente), tabelas pré-existentes em `public`, roles (`anon`, `authenticated`, `service_role`), extensões, `PGRST_DB_SCHEMAS` (garantindo que `private` **não** está exposto) e recursos da VPS (`free -h`, `df -h`, `docker stats --no-stream`).

> **Nota sobre testes locais:** Quando executados com `00_bootstrap_disposable_supabase_stubs.sql` em PostgreSQL puro, os stubs reproduzem apenas roles e `auth.uid()` básicos; mesmo com a imagem `public.ecr.aws/supabase/postgres`, o contêiner descartável local não substitui a validação de `PGRST_DB_SCHEMAS`, variáveis reais e rede do Supabase completo na HospedeAqui.

### Passo 2 — Backup completo pré-migration
```bash
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
mkdir -p /opt/varejomix-v2/backups
pg_dump -Fc --no-owner --no-acl -d postgres -f "/opt/varejomix-v2/backups/pre_m01_${TIMESTAMP}.dump"
sha256sum "/opt/varejomix-v2/backups/pre_m01_${TIMESTAMP}.dump" > "/opt/varejomix-v2/backups/pre_m01_${TIMESTAMP}.dump.sha256"
```

### Passo 3 — Teste de restauração isolado
Validar o artefato em banco temporário descartável antes de tocar no ambiente alvo:
```bash
pg_restore --list "/opt/varejomix-v2/backups/pre_m01_${TIMESTAMP}.dump" > /dev/null
# Restaurar em banco temporário isolado (nunca no banco principal) e checar contagem de tabelas
```

### Passo 4 — Aplicação controlada das 5 migrations
Aplicar com `ON_ERROR_STOP=1` na ordem exata:
1. `20261128000100_init_schemas_and_rbac.sql` → verificar criação de `private`, `admin_users` e `private.has_admin_role`.
2. `20261128000200_create_catalog_tables.sql` → verificar 5 tabelas de catálogo, índices parciais de imagem principal e constraints monetárias/dimensionais.
3. `20261128000300_create_inventory_tables.sql` → verificar 4 tabelas de estoque e trigger statement-level `trg_stock_movements_prevent_mutation`.
4. `20261128000400_rls_policies_and_views.sql` → verificar `rowsecurity = true` em todas as 10 tabelas e view `storefront_variants_v`.
5. `20261128000500_transactional_inventory_functions.sql` → verificar as 6 funções em `private` com `prosecdef = true` e `proconfig` contendo `search_path=pg_catalog`.

### Passo 5 — Testes de permissões por role pós-aplicação
Rodar verificação controlada por `anon` e `authenticated` (usando `BEGIN; ... ROLLBACK;` ou suíte `01_schema_rls_inventory_tests.sql` somente em staging/descartável), confirmando:
- `anon` lê `storefront_variants_v` sem `cost_cents`.
- `anon` e `authenticated` recebem `permission denied` em `private.*` e `inventory_balances`.
- `PostgREST` retorna `404` / não lista `private`.

### Passo 6 — Resposta a falhas (sem restore destrutivo automático)
- **Se falhar durante uma migration individual (`BEGIN ... COMMIT`):** a transação da migration é abortada automaticamente pelo PostgreSQL; **não** restaurar dump automaticamente. Inspecionar o erro, corrigir em nova revisão e reavaliar estado do schema.
- **Se houver problema lógico após aplicação (antes de dados reais):** aplicar migration reversa revisada por DBA.
- **Após dados operacionais reais:** nunca apagar `stock_movements`; ajustar saldos apenas via `private.stock_adjustment` com justificativa auditável.

### Passo 7 — Estratégia de backup externo criptografado para produção
- Dump lógico diário (`pg_dump -Fc`) + checksum SHA-256.
- Criptografia em repouso antes do envio externo (ex.: `age` ou `gpg` com chave pública offline/cofre de segredos).
- Envio automático para object storage externo isolado da mesma VPS (com versionamento e retenção mínima de 30 dias).
- Teste mensal automatizado de restauração em instância descartável para garantir RPO/RTO reais.
- **Nota:** Nenhum scheduler de backup ou de expiração (`private.release_expired_reservations`) foi implantado nesta etapa.
