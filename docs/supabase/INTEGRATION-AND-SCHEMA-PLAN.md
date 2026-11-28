# VarejoMix V2 — Plano de Integração Supabase Self-Hosted e Modelagem de Schema

**Status:** Planejamento arquitetural pré-migrations (nenhum SQL executado nesta etapa).  
**Infraestrutura alvo:** HospedeAqui Cloud 4G (Supabase self-hosted + PostgreSQL interno `postgres:5432`, database `postgres`).

---

## 1. Separação de Endpoints na HospedeAqui

Em implantações Supabase self-hosted com Docker/Reverse Proxy, existem três superfícies distintas que **nunca devem ser confundidas**:

| Superfície | Papel | Acesso pelo Next.js / Browser |
|---|---|---|
| **Supabase Studio** | Painel web administrativo (UI) acessível em domínio técnico HTTPS | **Nunca** usar como `NEXT_PUBLIC_SUPABASE_URL` |
| **API Gateway (Kong)** | Roteador HTTPS público que expõe `/auth/v1/*`, `/rest/v1/*`, `/storage/v1/*`, `/realtime/v1/*` | **Sim** — este é o valor correto de `NEXT_PUBLIC_SUPABASE_URL` |
| **PostgreSQL interno (`postgres:5432`)** | Banco relacional dentro da rede privada Docker | **Nunca** expor no browser nem assumir acesso público |

### Como identificar o endpoint correto da API na HospedeAqui
1. Conferir no painel/documentação da HospedeAqui ou no `docker-compose` / `.env` do Supabase o domínio público configurado para `SUPABASE_PUBLIC_URL` / `API_EXTERNAL_URL` (Kong).
2. Em algumas instalações self-hosted, o Studio e o Gateway compartilham o domínio com portas/subdomínios distintos (ex.: `studio.<domínio>` vs. `api.<domínio>` ou `supabase.<domínio>`). O endpoint válido da API responde JSON em `/auth/v1/health` e `/rest/v1/` (enquanto o Studio responde HTML `text/html`).
3. Confirmar também qual chave pública está ativa na instância (`ANON_KEY` JWT padrão ou `PUBLISHABLE_KEY`).

### Informações faltantes para ativar a conexão real
- `NEXT_PUBLIC_SUPABASE_URL` (URL HTTPS pública do API Gateway Kong).
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` (ou `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`).
- `SUPABASE_SERVICE_ROLE_KEY` (necessária apenas quando iniciarmos operações server-side privilegiadas, webhooks e jobs).

---

## 2. Arquitetura de Clientes no Next.js App Router (`src/lib/supabase/`)

| Módulo | Escopo | Persistência / Cookies | Uso Previsto |
|---|---|---|---|
| `env.ts` | Browser + Server | N/A | Valida URL do Gateway (rejeita Studio e `postgres:5432`) e isola `SUPABASE_SERVICE_ROLE_KEY` no servidor |
| `public.ts` | Server (anônimo) | Sem cookies / sem sessão | Leituras públicas futuras de catálogo (SSG/ISR/RSC cacheáveis) |
| `client.ts` | Browser (`'use client'`) | Cookies gerenciados via `@supabase/ssr` | Ações autenticadas no cliente (favoritos, conta, checkout logado) |
| `server.ts` | Server Components / Route Handlers / Server Actions | Cookies via `next/headers` | Leituras e mutações autenticadas respeitando RLS do usuário |
| `middleware.ts` + `src/middleware.ts` | Edge/Request pipeline | Lê `request.cookies` e atualiza `response.cookies` | Renova sessão Supabase apenas quando há cookie `sb-*` presente; sem impacto na homepage anônima |
| `auth.ts` | Server-only | Lê token via `server.ts` | `getVerifiedClaims()` (`getClaims()`) e `getVerifiedUser()` (`getUser()`); **nunca** usa `getSession()` como prova de autorização |
| `admin.ts` | Server-only (guardado contra `window`) | Sem sessão | Operações privilegiadas futuras (webhooks Mercado Pago, jobs de expiração de reserva, administração autorizada) |

---

## 3. Planejamento de Schema PostgreSQL (`public`) — Sem Execução de SQL

> **Regra de isolamento:** Não alterar os schemas internos gerenciados pelo Supabase (`auth`, `storage`, `realtime`). Todas as tabelas de domínio da VarejoMix ficam em `public`.

### 3.1 Catálogo
1. **`public.categories`**
   - `id uuid primary key default gen_random_uuid()`
   - `parent_id uuid references public.categories(id) on delete set null`
   - `slug text not null unique`
   - `name text not null`
   - `description text`
   - `image_path text`
   - `sort_order integer not null default 0`
   - `is_active boolean not null default true`
   - `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`
2. **`public.brands`**
   - `id uuid primary key default gen_random_uuid()`
   - `slug text not null unique`
   - `name text not null`
   - `is_active boolean not null default true`
   - `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`
3. **`public.products`**
   - `id uuid primary key default gen_random_uuid()`
   - `category_id uuid not null references public.categories(id)`
   - `brand_id uuid references public.brands(id)`
   - `slug text not null unique`
   - `title text not null`
   - `short_description text`
   - `description text`
   - `status text not null check (status in ('draft', 'active', 'archived')) default 'draft'`
   - `is_featured_best_seller boolean not null default false`
   - `is_daily_deal boolean not null default false`
   - `daily_deal_ends_at timestamptz`
   - `seo_title text`, `seo_description text`
   - `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`
4. **`public.product_variants`**
   - `id uuid primary key default gen_random_uuid()`
   - `product_id uuid not null references public.products(id) on delete cascade`
   - `sku text not null unique`
   - `gtin text` (opcional, EAN/GTIN)
   - `title text not null` (ex.: variação padrão, cor, voltagem)
   - `attributes jsonb not null default '{}'::jsonb`
   - **Preços e custo em centavos (`integer`):**
     - `price_cents integer not null check (price_cents > 0)`
     - `compare_at_price_cents integer check (compare_at_price_cents is null or compare_at_price_cents >= price_cents)`
     - `cost_cents integer check (cost_cents is null or cost_cents >= 0)` *(acesso restrito — nunca expor para `anon`)*
   - **Dimensões e peso para cotação real no Melhor Envio:**
     - `weight_grams integer not null check (weight_grams > 0)`
     - `height_cm numeric(8,2) not null check (height_cm > 0)`
     - `width_cm numeric(8,2) not null check (width_cm > 0)`
     - `length_cm numeric(8,2) not null check (length_cm > 0)`
   - `is_active boolean not null default true`
   - `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`
5. **`public.product_images`**
   - `id uuid primary key default gen_random_uuid()`
   - `product_id uuid not null references public.products(id) on delete cascade`
   - `variant_id uuid references public.product_variants(id) on delete set null`
   - `storage_path text not null` (caminho em bucket público de catálogo no Supabase Storage)
   - `alt_text text not null`
   - `sort_order integer not null default 0`
   - `is_primary boolean not null default false`
   - `created_at timestamptz not null default now()`

### 3.2 Estoque Próprio (Depósito Único Inicial Extensível) e Anti-Overselling
6. **`public.inventory_locations`**
   - `id uuid primary key default gen_random_uuid()`
   - `code text not null unique` (ex.: `'MAIN_CD'` para depósito central inicial)
   - `name text not null`
   - `postal_code char(8) not null` (CEP de origem para cotação Melhor Envio)
   - `is_default boolean not null default false`
   - `is_active boolean not null default true`
   - `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`
7. **`public.inventory_balances`**
   - `id uuid primary key default gen_random_uuid()`
   - `variant_id uuid not null references public.product_variants(id) on delete cascade`
   - `location_id uuid not null references public.inventory_locations(id) on delete restrict`
   - `on_hand integer not null default 0 check (on_hand >= 0)`
   - `reserved integer not null default 0 check (reserved >= 0)`
   - `updated_at timestamptz not null default now()`
   - Constraints críticas:
     - `unique (variant_id, location_id)`
     - `check (reserved <= on_hand)` *(garantia física no PostgreSQL contra overselling)*
   - Disponível para venda calculado como coluna gerada: `available integer generated always as (on_hand - reserved) stored`.
8. **`public.stock_movements`** *(ledger imutável — append-only)*
   - `id uuid primary key default gen_random_uuid()`
   - `variant_id uuid not null references public.product_variants(id) on delete restrict`
   - `location_id uuid not null references public.inventory_locations(id) on delete restrict`
   - `movement_type text not null check (movement_type in ('initial_entry', 'purchase_entry', 'manual_adjustment', 'reservation_commit', 'return_restock', 'loss'))`
   - `quantity_delta integer not null check (quantity_delta <> 0)`
   - `reference_type text not null` (ex.: `'order'`, `'admin_adjustment'`, `'return'`)
   - `reference_id text`
   - `idempotency_key text unique`
   - `actor_user_id uuid` (referência lógica a `auth.users.id`)
   - `reason text not null`
   - `created_at timestamptz not null default now()`
9. **`public.stock_reservations`**
   - `id uuid primary key default gen_random_uuid()`
   - `variant_id uuid not null references public.product_variants(id) on delete restrict`
   - `location_id uuid not null references public.inventory_locations(id) on delete restrict`
   - `checkout_session_id text not null`
   - `order_id uuid` (preenchido ao gravar pedido imutável)
   - `quantity integer not null check (quantity > 0)`
   - `status text not null check (status in ('active', 'committed', 'released', 'expired')) default 'active'`
   - `expires_at timestamptz not null`
   - `idempotency_key text not null unique`
   - `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`

---

## 4. Estratégia de Transações, RPCs e RLS

### 4.1 Funções RPC Transacionais (`SECURITY DEFINER`, `SET search_path = public, pg_temp`)
- **`rpc_reserve_stock(p_items jsonb, p_checkout_session_id text, p_ttl_minutes int, p_idempotency_key text)`**
  - Executa em transação única; ordena `variant_id` em ordem crescente antes de aplicar `SELECT ... FROM inventory_balances FOR UPDATE` para eliminar deadlocks.
  - Libera reservas expiradas (`expires_at <= now()`) da variante se aplicável antes de checar saldo.
  - Verifica `(on_hand - reserved) >= qty` para cada item; em qualquer insuficiência, aborta a transação inteira.
  - Incrementa `reserved` condicionalmente e insere linhas em `stock_reservations`.
- **`rpc_commit_stock_reservation(p_order_id uuid, p_idempotency_key text)`**
  - Chamado exclusivamente no backend após confirmação validada de pagamento (webhook + reconciliação API).
  - Atualiza reserva `active -> committed`, decrementa `on_hand` e `reserved` na mesma transação e grava evento em `stock_movements` com `idempotency_key`.
- **`rpc_release_stock_reservation(p_reservation_id uuid, p_reason text)`** e **`rpc_expire_stale_reservations()`**
  - Devolve `reserved` quando o checkout expira ou o pagamento é recusado/cancelado antes da expedição; idempotente via verificação de `status = 'active'`.

### 4.2 Row Level Security (RLS)
1. **Habilitar RLS (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`) em todas as 9 tabelas.**
2. **Leitura pública controlada (`anon` / `authenticated`):**
   - `categories`, `brands`: `SELECT` apenas onde `is_active = true`.
   - `products`: `SELECT` apenas onde `status = 'active'`.
   - `product_variants`: `SELECT` apenas para variantes ativas de produtos ativos, **restringindo `cost_cents`** via `REVOKE SELECT (cost_cents)` / view pública `v_storefront_variants` (custo nunca exposto na Data API pública).
   - `product_images`: `SELECT` vinculado a produtos ativos.
   - `inventory_balances`: **sem exposição direta de quantidades brutas internas** para `anon`; expor apenas disponibilidade booleana ou faixa via view/RPC pública controlada (`in_stock: available > 0`).
3. **Escrita e tabelas sensíveis (`stock_movements`, `stock_reservations`, `inventory_locations`):**
   - Nenhuma política de `INSERT`, `UPDATE` ou `DELETE` para `anon` ou `authenticated`.
   - Toda mutação ocorre via backend Next.js autorizado (`service_role` restrito ao servidor + validação de papel RBAC e `getVerifiedUser()`) ou via RPCs `SECURITY DEFINER` com `EXECUTE` revogado de `anon`/`authenticated` quando internas.
