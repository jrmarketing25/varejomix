-- VarejoMix V2 — Inspeção Somente Leitura da Instância HospedeAqui
-- ATENÇÃO: NÃO executar automaticamente sem autorização explícita.
-- Estas consultas são 100% somente leitura e servem para validar compatibilidade antes de aplicar migrations.

-- 1. Versão do PostgreSQL e banco/usuário atuais
SELECT version() AS postgres_version, current_database() AS db_name, current_user AS active_user;

-- 2. Schemas existentes
SELECT schema_name, schema_owner
FROM information_schema.schemata
ORDER BY schema_name;

-- 3. Tabelas já existentes em public (nunca assumir que o banco está vazio)
SELECT tablename, tableowner, rowsecurity
FROM pg_catalog.pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 4. Roles relevantes do Supabase e atributos de privilégio
SELECT
  rolname,
  rolsuper,
  rolinherit,
  rolcreaterole,
  rolcreatedb,
  rolcanlogin,
  rolbypassrls
FROM pg_catalog.pg_roles
WHERE rolname IN ('postgres', 'anon', 'authenticated', 'service_role', 'authenticator', 'supabase_admin')
   OR rolname LIKE 'varejomix%'
ORDER BY rolname;

-- 5. Extensões instaladas (confirmar suporte a gen_random_uuid / pgcrypto / pg_cron)
SELECT extname, extversion, extnamespace::regnamespace::text AS schema_name
FROM pg_catalog.pg_extension
ORDER BY extname;

-- 6. Presença do schema auth e função auth.uid()
SELECT
  EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') AS has_auth_users,
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'auth' AND p.proname = 'uid'
  ) AS has_auth_uid;

-- 7. Comandos SOMENTE LEITURA na VPS HospedeAqui (executar manualmente antes do deploy):
-- 7.1 Schemas expostos pelo PostgREST (confirmar que 'public' está exposto e 'private' NÃO está):
-- docker inspect <container_rest> --format '{{range .Config.Env}}{{println .}}{{end}}' | grep -E 'PGRST_DB_SCHEMAS|PGRST_DB_ANON_ROLE'
--
-- 7.2 Recursos disponíveis da VPS (memória, disco e consumo dos contêineres):
-- free -h && df -h && docker stats --no-stream
