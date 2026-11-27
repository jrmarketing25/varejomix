-- ==============================================================================
-- VarejoMix — Gestão de Perfis e Permissões PostgreSQL 17
-- Estratégia de Menor Privilégio: Migrações (Admin) vs. Runtime da Aplicação
-- ==============================================================================

-- 1. Criação / Verificação dos Usuários (Executar como postgres / superuser)
-- NOTA: As senhas reais são injetadas exclusivamente via Docker secrets no servidor.
-- DO $$
-- BEGIN
--   IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'varejomix_admin') THEN
--     CREATE ROLE varejomix_admin WITH LOGIN PASSWORD 'DEFINIDA_VIA_SECRETS';
--   END IF;
--   IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'varejomix_app') THEN
--     CREATE ROLE varejomix_app WITH LOGIN PASSWORD 'DEFINIDA_VIA_SECRETS';
--   END IF;
-- END $$;

-- 2. Conexão ao banco varejomix
-- \c varejomix

-- 3. Configurações de Conexão e Schema
GRANT CONNECT ON DATABASE varejomix TO varejomix_admin;
GRANT CONNECT ON DATABASE varejomix TO varejomix_app;

-- 4. Permissões de Administração / Migrações (varejomix_admin)
-- O usuário de migração é o proprietário do schema ou recebe direitos DDL completos
ALTER SCHEMA public OWNER TO varejomix_admin;
GRANT ALL ON SCHEMA public TO varejomix_admin;
GRANT ALL ON ALL TABLES IN SCHEMA public TO varejomix_admin;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO varejomix_admin;

-- 5. Restrição de Segurança no Schema Público
-- Revoga privilégios públicos para evitar criação acidental de tabelas por usuários sem permissão
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM varejomix_app;

-- 6. Permissões Limitadas de Runtime da Aplicação (varejomix_app)
-- Permissão de uso do schema
GRANT USAGE ON SCHEMA public TO varejomix_app;

-- 6.1. Permissões DML padrão nas tabelas operacionais (sem DDL / sem DROP / sem ALTER)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "categories" TO varejomix_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "brands" TO varejomix_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "products" TO varejomix_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "product_variants" TO varejomix_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "product_images" TO varejomix_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "inventory_locations" TO varejomix_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "inventory_balances" TO varejomix_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "stock_reservations" TO varejomix_app;

-- 6.2. Proteção Estrita da Trilha de Auditoria (stock_movements)
-- Apenas SELECT e INSERT são permitidos. UPDATE, DELETE e TRUNCATE são terminantemente proibidos.
GRANT SELECT, INSERT ON TABLE "stock_movements" TO varejomix_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "stock_movements" FROM varejomix_app;

-- Permissões em sequências para chaves primárias e autoincremento
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO varejomix_app;

-- 7. Estratégia de Privilégios Padrão para Migrações Futuras
ALTER DEFAULT PRIVILEGES FOR ROLE varejomix_admin IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO varejomix_app;

ALTER DEFAULT PRIVILEGES FOR ROLE varejomix_admin IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO varejomix_app;

-- 8. Verificação de Auditoria de Permissões
-- SELECT table_name, privilege_type 
-- FROM information_schema.role_table_grants 
-- WHERE grantee = 'varejomix_app'
-- ORDER BY table_name, privilege_type;
