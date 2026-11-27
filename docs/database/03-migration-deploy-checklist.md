# VarejoMix — Checklist Operacional de Implantação e Deploy na VPS Hostinger

**Fase:** 1.4A / Preparação e Plano de Execução Controlado  
**Ambiente:** Hostinger VPS KVM 1 (`varejomix.shop`)  
**Banco:** PostgreSQL 17 (`varejomix-postgres` na rede `varejomix_backend`)  
**Usuário Administrativo:** `varejomix_admin` (apenas para migrations e backup)  
**Usuário de Runtime:** `varejomix_app` (DML restrito, sem DDL)  
**Data:** 12/11/2026  

---

## 1. Arquivos a Serem Transferidos para o Servidor Hostinger

Os seguintes arquivos modificados localmente devem ser enviados para a VPS (`/opt/varejomix/app`):

| Arquivo Origem (Windows) | Destino na VPS | Finalidade |
| :--- | :--- | :--- |
| `Dockerfile` | `/opt/varejomix/app/Dockerfile` | Suporte ao target `migration-runner` com CLI Prisma 7 |
| `prisma.config.ts` | `/opt/varejomix/app/prisma.config.ts` | Resolução segura de senha via arquivo secret |
| `prisma/schema.prisma` | `/opt/varejomix/app/prisma/schema.prisma` | Schema oficial com enum `EXPIRED_PAYMENT_RECEIVED` |
| `prisma/migrations/**` | `/opt/varejomix/app/prisma/migrations/` | Migration oficial `20261111180000_init_catalog_and_inventory` |
| `docs/database/01-roles-and-permissions.sql` | `/opt/varejomix/app/docs/database/` | Script idempotente de grants e imutabilidade |
| `docker-compose.yml` | `/opt/varejomix/app/docker-compose.yml` | Compose de produção da aplicação Web |
| `src/core/**` | `/opt/varejomix/app/src/core/` | Serviços de catálogo e estoque auditados |

> [!NOTE]
> Método recomendado de transferência: `git pull origin feat/postgres-foundation` no diretório `/opt/varejomix/app`, garantindo rastreabilidade exata de hash de commit.

---

## 2. Gates e Checklist Passo a Passo de Execução

### GATE 0: Autorização Prévia e Congelamento de Escopo [INTERVENÇÃO HUMANA]
- [ ] Confirmação de autorização explícita do usuário no chat para acesso e execução remota na VPS.
- [ ] Working tree local limpo e testes locais (`npm run test`) 100% aprovados.
- [ ] Garantir que o Caddy esteja mantendo a proteção `basic_auth` ativa no domínio `varejomix.shop`.

---

### ETAPA 1: Conexão e Verificação de Estado da Infraestrutura
Conectar à VPS via SSH e verificar integridade dos contêineres:
```bash
# 1.1. Verificar se o contêiner postgres está ativo e saudável
docker ps --filter "name=varejomix-postgres" --format "table {{.Names}}\t{{.Status}}\t{{.Networks}}"

# 1.2. Verificar integridade dos arquivos de secrets (permissões 600)
ls -la /opt/varejomix/infra/secrets/
chmod 600 /opt/varejomix/infra/secrets/*
```
*Verificação:* O contêiner `varejomix-postgres` deve estar `Up` e os secrets legíveis apenas pelo proprietário (`-rw-------`).

---

### ETAPA 2: Snapshot Consistente Pré-Deploy [OBRIGATÓRIO / NÃO DESTRUTIVO]
Gerar o backup frio consistente com `pg_dump -Fc` antes de qualquer alteração de DDL:
```bash
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
mkdir -p /opt/varejomix/backups

# Execução do dump via role administrativa utilizando segredo montado
docker exec -i varejomix-postgres pg_dump \
  -U varejomix_admin \
  -d varejomix \
  -Fc \
  -v \
  -f "/tmp/backup_pre_deploy_${TIMESTAMP}.dump"

# Copia para o host
docker cp varejomix-postgres:/tmp/backup_pre_deploy_${TIMESTAMP}.dump /opt/varejomix/backups/
docker exec varejomix-postgres rm "/tmp/backup_pre_deploy_${TIMESTAMP}.dump"

# Verifica se o arquivo de backup foi gerado e possui tamanho válido
ls -lh /opt/varejomix/backups/backup_pre_deploy_${TIMESTAMP}.dump
```
*Verificação de Integridade:* Validar que o tamanho do arquivo é maior que zero antes de prosseguir para a Etapa 3.

---

### ETAPA 3: Build do Migration Runner Efêmero (Prisma 7 Dedicado)
No diretório `/opt/varejomix/app`, construir a imagem temporária dedicada para a execução da migração:
```bash
cd /opt/varejomix/app

# Constrói o target dedicado migration-runner (contendo CLI oficial do Prisma 7 e migrations)
docker build --target migration-runner -t varejomix-migration-runner:latest .
```
*Verificação:* Executar `docker image inspect varejomix-migration-runner:latest --format '{{.Id}}'` e confirmar existência da imagem.

---

### ETAPA 4: Execução Segura de `prisma migrate deploy` na Rede Privada
Executar a migração via contêiner efêmero na rede interna `varejomix_backend`, montando o secret como arquivo de leitura sem expor senhas em flags ou variáveis de ambiente:
```bash
# Executa a migração conectando na rede privada varejomix_backend
docker run --rm \
  --network varejomix_backend \
  -v /opt/varejomix/infra/secrets/postgres_password:/run/secrets/admin_password:ro \
  -e DB_ADMIN_PASSWORD_FILE=/run/secrets/admin_password \
  -e DB_HOST=varejomix-postgres \
  -e DB_PORT=5432 \
  -e DB_ADMIN_USER=varejomix_admin \
  -e DB_NAME=varejomix \
  varejomix-migration-runner:latest
```
*Verificação:* O comando deve emitir:
`1 migration found in prisma/migrations`  
`Applying migration 20261111180000_init_catalog_and_inventory`  
`All migrations have been successfully applied.`

> [!WARNING]
> **Ação Imediata em Caso de Falha na Migração:**
> Se o comando falhar, NÃO prosseguir. Avaliar o log emitido. Como o PostgreSQL 17 executa migrações DDL sob transação atômica, o schema sofreu rollback automático no banco.

---

### ETAPA 5: Aplicação Idempotente de Grants e Menor Privilégio
Aplicar o script de permissões da role `varejomix_app` garantindo que ela não tenha privilégios DDL e não possa alterar a tabela de auditoria:
```bash
docker exec -i varejomix-postgres psql -U varejomix_admin -d varejomix < /opt/varejomix/app/docs/database/01-roles-and-permissions.sql
```

---

### ETAPA 6: Auditoria e Validação Rigorosa Pós-Deploy
Executar consultas de verificação para comprovar tabelas e permissões:
```bash
# 6.1. Conferir que as 9 tabelas foram criadas com proprietário varejomix_admin
docker exec -i varejomix-postgres psql -U varejomix_admin -d varejomix -c "
  SELECT tablename, tableowner 
  FROM pg_tables 
  WHERE schemaname = 'public' 
  ORDER BY tablename;
"

# 6.2. Conferir que a tabela stock_movements possui APENAS SELECT e INSERT para varejomix_app
docker exec -i varejomix-postgres psql -U varejomix_admin -d varejomix -c "
  SELECT table_name, privilege_type 
  FROM information_schema.role_table_grants 
  WHERE grantee = 'varejomix_app' AND table_name = 'stock_movements'
  ORDER BY privilege_type;
"

# 6.3. Conferir existência da trigger de imutabilidade
docker exec -i varejomix-postgres psql -U varejomix_admin -d varejomix -c "
  SELECT trigger_name, event_manipulation, action_statement 
  FROM information_schema.triggers 
  WHERE event_object_table = 'stock_movements';
"
```

---

### ETAPA 7: Atualização e Reinicialização da Aplicação Web
Construir a imagem minimalista de produção (`runner`) e iniciar a aplicação:
```bash
cd /opt/varejomix/app

# Constrói a imagem standalone oficial de produção
docker build --target runner -t varejomix-web:latest .

# Reinicia a aplicação via Docker Compose
docker compose up -d --force-recreate web

# Checa logs e healthcheck
docker compose logs --tail=50 -f web
```
*Verificação:* Executar `curl -k -I http://127.0.0.1:3000` ou testar via domínio com HTTPS e basic_auth (`https://varejomix.shop`). Deve retornar HTTP 200 (ou 401 do basic_auth se sem credencial).

---

## 3. Riscos Residuais e Procedimentos de Contingência

| Risco | Impacto | Mitigação Operacional |
| :--- | :--- | :--- |
| **Timeout de Conexão na Rede Backend** | Falha na execução da migração. | O contêiner de migração conecta na rede `varejomix_backend` diretamente por nome de serviço `varejomix-postgres`. DNS do Docker Engine resolve localmente. |
| **Inconsistência de Permissão de Secret** | O migration runner não consegue ler a senha administrativa. | Verificado explicitamente na Etapa 1.2 com `chmod 600`. |
| **Interrupção de Rede Durante o Deploy** | Deploy incompleto. | Todas as instruções DDL estão contidas em transação única no PostgreSQL 17. O estado do banco permanece consistente. |
