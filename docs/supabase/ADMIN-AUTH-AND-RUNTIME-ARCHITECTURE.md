# VarejoMix V2 — Arquitetura de Autenticação Administrativa e Role `varejomix_runtime`

**Status:** Fundação implementada no código e documentada. **Nenhuma conta administrativa ou role `varejomix_runtime` foi criada remotamente nesta etapa.**

---

## 1. Princípios e Separação de Superfícies

A arquitetura da VarejoMix V2 separa estritamente quatro níveis de acesso:

| Superfície | Cliente / Conexão | Chave / Credencial | Escopo Permitido |
| :--- | :--- | :--- | :--- |
| **Leitura Pública (Vitrine / SSR sem sessão)** | `createPublicSupabaseClient()` (`src/lib/supabase/public.ts`) | `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Apenas `categories`, `brands`, `products`, `product_images`, `product_variants` (sem `cost_cents`) e `storefront_variants_v` sob RLS `anon`. |
| **Sessão Autenticada SSR / Middleware** | `createServerSupabaseClient()` (`src/lib/supabase/server.ts`) + `updateSupabaseSession()` (`src/lib/supabase/middleware.ts`) | `@supabase/ssr` (cookies HTTP gerenciados no servidor) + chave pública | Autenticação real no Supabase Auth (`getUser()` / `getClaims()`) e leitura do próprio vínculo em `public.admin_users` (`admin_users_read_self`). |
| **Operações Privilegiadas Server-Only (API / Admin)** | `createSupabaseAdminClient()` (`src/lib/supabase/admin.ts`) | `SUPABASE_SERVICE_ROLE_KEY` (somente servidor) | Rotinas administrativas futuras no backend após aprovação explícita em `requireAdmin()`, webhooks autenticados e manutenção. |
| **Execução SQL Interna (`private.*`)** | Pool PostgreSQL (`pg`) server-side na rede privada Docker *(planejado)* | Role dedicada `varejomix_runtime` *(planejada)* | Execução transacional direta das funções `private.stock_entry`, `private.stock_adjustment`, `private.reserve_stock`, `private.confirm_reservation`, `private.cancel_reservation` e `private.release_expired_reservations`. |

---

## 2. Fluxo de Login Real e Verificação no Servidor

1. **Login via Supabase Auth (`@supabase/ssr`):**
   - O navegador autentica-se exclusivamente contra o endpoint GoTrue (`/auth/v1`) usando `createBrowserSupabaseClient()` (`src/lib/supabase/client.ts`).
   - Os cookies de sessão são sincronizados pelo middleware (`src/middleware.ts` -> `updateSupabaseSession()`), que só aciona renovação quando existem cookies `sb-*` (mantendo visitas anônimas à homepage sem chamadas de rede extras).
2. **Verificação Obrigatória de Identidade no Servidor (`src/lib/supabase/auth.ts`):**
   - `getVerifiedUser()` chama `supabase.auth.getUser()`, validando o token diretamente no servidor Auth a cada decisão sensível.
   - `getVerifiedClaims()` usa `supabase.auth.getClaims()`.
   - É **proibido** confiar em `getSession()` ou em campos mutáveis pelo usuário (`user_metadata`) para conceder acesso administrativo.
3. **Autorização Administrativa via `public.admin_users` (`src/lib/supabase/admin-auth.ts`):**
   - `getVerifiedAdmin(allowedRoles?)` exige `getVerifiedUser()` não nulo e consulta `public.admin_users` com o cliente SSR autenticado (`SELECT user_id, role, is_active FROM public.admin_users WHERE user_id = $1 AND is_active = true`), protegido pela política RLS `admin_users_read_self`.
   - `requireAdmin(allowedRoles?)` lança `AdminAuthorizationError` com status `401` (não autenticado), `403` (sem vínculo ativo ou papel insuficiente) ou `503` (Supabase não configurado).
   - **Proibição de `supabase.rpc` no schema `private`:** O schema `private` não é exposto no `PGRST_DB_SCHEMAS` (`HTTP 406 PGRST106`). Nenhuma rota Next.js deve chamar `supabase.rpc('reserve_stock')` ou similar via PostgREST; todas as funções `private.*` serão invocadas exclusivamente server-side via pool SQL autenticado como `varejomix_runtime` (ou `service_role` apenas em fluxos internos estritos de servidor).

---

## 3. Matriz RBAC por Função Administrativa

A tabela `public.admin_users` restringe `role` aos cinco papéis abaixo (`CHECK`), todos protegidos contra autoatribuição:

| Função (`role`) | Capacidades Previstas | Escopo Negado |
| :--- | :--- | :--- |
| `admin` | Gestão de vínculos em `admin_users`, catálogo completo, ajustes de estoque, expedição, fiscal/financeiro e suporte | Acesso direto ao schema `auth.*` via cliente; alteração de `stock_movements` (imutável para todos) |
| `catalog` | Leitura e gestão de `categories`, `brands`, `products`, `product_variants` e `product_images` | Alteração de `admin_users`, movimentação financeira ou alteração de saldos sem autorização |
| `expedition` | Leitura de estoque operacional, entrada de estoque (`stock_entry`) e fluxo de expedição | Edição de preços, `admin_users` e ajustes fiscais |
| `finance_fiscal` | Leitura financeira, pedidos, pagamentos e conciliação fiscal | Edição de catálogo, expedição ou `admin_users` |
| `support` | Consulta de pedidos, status de reservas e atendimento ao cliente | Escrita de catálogo, estoque, financeiro e `admin_users` |

---

## 4. Proteção Contra Autoatribuição de Papel e Vazamento de Credenciais

1. **Bloqueio no Banco de Dados (já aplicado nas migrations 0001 e 0004):**
   - `anon` e `authenticated` não possuem `INSERT`, `UPDATE`, `DELETE` nem `TRUNCATE` em `public.admin_users`.
   - RLS está ativa em `public.admin_users`, com única política pública/autenticada `admin_users_read_self` (`SELECT` restrito a `user_id = auth.uid() AND is_active = true`).
   - Qualquer cadastro comum (`auth.signUp`) cria apenas registro em `auth.users`, nunca em `public.admin_users`.
   - Campo `granted_by` registra qual administrador autorizou a inclusão.
2. **Bloqueio na Aplicação:**
   - `admin.ts`, `env.ts` (`getServerSupabaseAdminEnv()`) e `admin-auth.ts` lançam exceção imediata se executados quando `typeof window !== "undefined"`.
   - Nenhuma chave privilegiada (`SUPABASE_SERVICE_ROLE_KEY` ou credencial `varejomix_runtime`) usa prefixo `NEXT_PUBLIC_`.

---

## 5. Estratégia Segura de Provisionamento do Administrador Inicial

> [!IMPORTANT]
> **Regra de Fase Atual:** Nenhum usuário administrativo foi criado ou promovido nesta etapa.

Quando a criação do primeiro administrador for explicitamente autorizada:

1. Criar o usuário real no Supabase Auth (via Supabase Studio da instância VarejoMix ou Admin API server-side) utilizando e-mail corporativo dedicado, senha forte única e **autenticação em dois fatores (MFA/TOTP) obrigatória**. Nunca criar usuário com senha padrão ou e-mail genérico em migration versionada.
2. Capturar o `id` (UUID) real gerado em `auth.users`.
3. Executar em transação controlada no contêiner `hospedeaqui-0088dcc3-4d8d-40e3-a1a0-8eb6fe62af14-db` (registrando `granted_by` igual ao próprio `user_id` apenas para o bootstrap do primeiro `admin`):
   ```sql
   BEGIN;
   INSERT INTO public.admin_users (user_id, role, is_active, granted_by)
   VALUES ('<UUID_REAL_AUTH_USERS>', 'admin', true, '<UUID_REAL_AUTH_USERS>');
   COMMIT;
   ```
4. Validar login no servidor via `requireAdmin(["admin"])` confirmando retorno `ok: true` e bloqueio de contas não vinculadas (`403 not_admin`).
5. Demais operadores (`catalog`, `expedition`, `finance_fiscal`, `support`) só podem ser provisionados posteriormente por um `admin` já autenticado, preenchendo `granted_by` com o UUID do operador `admin` concedente.

---

## 6. Especificação da Futura Role `varejomix_runtime` (Menores Privilégios)

Para evitar o uso de `postgres` ou `service_role` em conexões SQL diretas do backend Next.js, fica planejada para implantação futura controlada a role `varejomix_runtime`:

- **Atributos obrigatórios:** `LOGIN`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOINHERIT`, `NOBYPASSRLS` (ou `NOREPLICATION`, sem bypass global; as rotinas críticas rodam via `SECURITY DEFINER` com escopo explícito).
- **Conexão:** Apenas via rede privada Docker da aplicação Next.js (ou pooler interno), com senha forte armazenada exclusivamente em secret/variável server-only no servidor (`DATABASE_RUNTIME_URL`), nunca no Git.
- **Privilégios mínimos planejados:**
  - `GRANT CONNECT ON DATABASE postgres TO varejomix_runtime;`
  - `GRANT USAGE ON SCHEMA public, private TO varejomix_runtime;`
  - `GRANT EXECUTE` restrito às funções `private.has_admin_role`, `private.stock_entry`, `private.stock_adjustment`, `private.reserve_stock`, `private.confirm_reservation`, `private.cancel_reservation` e `private.release_expired_reservations`.
  - **Proibições:** Zero privilégios DDL (`CREATE`, `ALTER`, `DROP`), zero `UPDATE`/`DELETE`/`TRUNCATE` em `public.stock_movements`, zero acesso a `vault.*`, `auth.*` (escrita) ou à segunda instância Supabase da VPS.
