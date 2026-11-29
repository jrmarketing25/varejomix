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

## 5. Estratégia Segura de Provisionamento do Administrador Inicial (`/admin/cadastro`)

> [!IMPORTANT]
> **Regra de Fase Atual:** Nenhum usuário administrativo foi criado ou promovido remotamente nesta etapa, e a Migration `0007` ainda aguarda autorização explícita para aplicação na HospedeAqui.

O fluxo autônomo seguro implementado na rota `/admin/cadastro` (`POST /api/admin/auth/bootstrap`) elimina a necessidade de acesso manual ao Supabase Studio mantendo proteção estrita:

1. **Credencial única de instalação (server-only):** requer `ADMIN_BOOTSTRAP_SECRET` (mínimo 32 caracteres aleatórios) e `SUPABASE_SERVICE_ROLE_KEY` configurados exclusivamente no servidor, além da Migration `0007` (`admin_bootstrap_state`, `auth_rate_limits`, `admin_audit_logs` e RPCs atômicas) aplicada.
2. **Não enumeração pública:** nem `/admin/cadastro` nem `POST /api/admin/auth/bootstrap` revelam publicamente se já existe administrador cadastrado (`403` genérico para segredo inválido, concorrência ou instalação já concluída).
3. **Rate limiting persistente fail-closed:** `admin_check_rate_limit` bloqueia tentativas repetidas em PostgreSQL (`5` tentativas / `15` min por hash de IP). Se a camada persistente estiver indisponível, o endpoint falha fechado (`503`).
4. **Lock singleton e concorrência:** `admin_claim_bootstrap` usa `SELECT ... FOR UPDATE` na linha única de `public.admin_bootstrap_state`, permitindo no máximo uma requisição simultânea. Em caso de queda abrupta do processo com lock `in_progress`, o lease de `60s` (`locked_until`) expira automaticamente e permite nova tentativa apenas se `admin_users` continuar vazio e o estado não tiver sido selado.
5. **Criação oficial no Auth, compensação e quarentena:** cria o usuário via `auth.admin.createUser` com `email_confirm: true` **restrito exclusivamente** ao bootstrap autorizado (compensando a ausência atual de SMTP transacional sem desativar confirmação globalmente). Em caso de falha na gravação em PostgreSQL, o backend tenta excluir o usuário recém-criado via `auth.admin.deleteUser(userId)`:
   - Se a exclusão funcionar, chama `admin_release_bootstrap_lock(...)` voltando a `pending` sem contas órfãs.
   - Se a exclusão falhar, chama `admin_mark_bootstrap_compensation_failed(...)`, colocando a instalação em quarentena permanente `compensation_required` e auditando `bootstrap.compensation_failed` com o `orphan_user_id` para saneamento manual antes de qualquer nova tentativa.
6. **Fechamento definitivo e recuperação operacional:** `admin_complete_bootstrap` grava `role = 'admin'`, `is_active = true`, sela `admin_bootstrap_state.status = 'completed'` e registra evento `bootstrap.completed` em `public.admin_audit_logs` (append-only). A remoção ou desativação posterior de administradores **nunca** reabre `/admin/cadastro`; eventual recuperação de desastre exige intervenção operacional autenticada no servidor.
7. **Pós-instalação imediata e Etapa 7 (Homologação Local com Backend Remoto):**
   - Testar `/admin/cadastro` localmente contra a HospedeAqui apenas após autorização explícita e implantação da `0007`, fornecendo `SUPABASE_SERVICE_ROLE_KEY` e `ADMIN_BOOTSTRAP_SECRET` temporário apenas no servidor `.env.local` (nunca em logs, terminal ou frontend).
   - Confirmar que a segunda chamada após conclusão recebe bloqueio (`403`) e remover imediatamente `ADMIN_BOOTSTRAP_SECRET` do ambiente.
   - Validar em seguida login real (`/admin/login`), dashboard (`/admin`), gestão em `/admin/usuarios`, logout e proteção RBAC.

---

## 5B. Auditoria Real de MFA e SMTP no GoTrue Self-Hosted

Inspeção realizada em `2026-11-29` no endpoint `/auth/v1/settings` (`HTTP 200`) e no contêiner `hospedeaqui-0088dcc3-4d8d-40e3-a1a0-8eb6fe62af14-auth`:

| Parâmetro Observado | Valor / Estado Atual | Impacto e Ação Recomendada |
| :--- | :--- | :--- |
| `GOTRUE_JWT_EXP` | `3600` (1 hora) | Renovação via cookies `@supabase/ssr` no middleware e revalidação `getUser()` no servidor. |
| `GOTRUE_DISABLE_SIGNUP` | `false` (`mailer_autoconfirm = false`) | Cadastro público permanece ativo para clientes futuros da loja; admin é bloqueado pelo vínculo obrigatório em `public.admin_users`. |
| `GOTRUE_SMTP_HOST` / `USER` | `supabase-mail` / `fake_mail_user` | SMTP da instância ainda usa container placeholder de teste. Configurar SMTP transacional real antes de habilitar recuperação de senha por e-mail em produção. |
| **MFA TOTP (Autenticador)** | Suportado nativamente no GoTrue v2.186.0 (não há bloqueio via API para `totp`; `external_phone = false`) | **Pendente de ativação no painel:** adicionar fluxo `/admin/configuracoes` de enrollment/verificação TOTP e exigir nível `aal2` no servidor para administradores em produção. |

---

## 5C. Trilha de Auditoria Administrativa (Migration `0007`)

A tabela imutável append-only `public.admin_audit_logs` (homologada na Migration `0007` com trigger `trg_admin_audit_logs_prevent_mutation` e contrato `AdminAuditEventContract` em [security.ts](file:///d:/Projetos%20de%20IA/VarejoMix%20V2/src/lib/admin/security.ts)) registra eventos de segurança sem segredos ou IPs em claro (`bootstrap.rejected_secret`, `bootstrap.failed_compensated`, `bootstrap.compensation_failed`, `bootstrap.completed`, `auth.login_denied_not_admin`, `admin_user.created`, `admin_user.updated` e `admin_user.compensation_failed`).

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
