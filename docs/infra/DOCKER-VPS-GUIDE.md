# VarejoMix — Guia de Arquitetura e Deploy Técnico na VPS Hostinger

**Servidor:** Hostinger VPS KVM 1 &bull; Ubuntu 22.04 LTS &bull; 1 vCPU &bull; 4 GB RAM  
**Contêiner PostgreSQL Existente:** `varejomix-postgres` (PostgreSQL 17)  
**Compose Existente do Banco:** `/opt/varejomix/infra/compose.yaml`  
**Rede Interna Existente:** `varejomix_backend` (`internal: true` — isolada, sem saída para internet)  
**Volume Existente:** `varejomix_postgres_data`  
**Segredos na VPS:**
- Senha da Aplicação: `/opt/varejomix/infra/secrets/app_db_password`
- Senha Administrativa: `/opt/varejomix/infra/secrets/postgres_password`
**Diretório do Projeto Next.js na VPS:** `/opt/varejomix/app`

---

## 1. Topologia de Rede e Isolamento de Tráfego

```
[ Internet Externa ]
      │ (HTTPS 443 / HTTP 80)
      ▼
[ Nginx Reverse Proxy / Hostinger VPS Host ]
      │ (127.0.0.1:3000)
┌─────┼──────────────────────────────────────────────────────────────┐
│     │                                                              │
│     ▼ (Porta 3000 local)                                           │
│  ┌───────────────────────┐             ┌────────────────────────┐  │
│  │     varejomix-web     │             │   varejomix-postgres   │  │
│  │ (Next.js 16 Stand)    │             │    (PostgreSQL 17)     │  │
│  │                       │             │                        │  │
│  │ User: varejomix_app   │             │ Users: admin & app     │  │
│  └──────────┬────────────┘             └───────────┬────────────┘  │
│             │                                      │               │
│             │ Rede 1: varejomix_backend (privada)  │               │
│             └──────────────────────────────────────┘               │
│               • internal: true (SEM ACESSO À INTERNET)             │
│               • Porta 5432 NUNCA EXPOSTA PUBLICAMENTE              │
│               • Comunicação via DNS Docker: postgres:5432          │
│                                                                    │
│             ┌───────────────────────────────────────────────┐      │
│             │ Rede 2: varejomix_public (ponte com gateway)  │      │
│             └───────────────────────┬───────────────────────┘      │
│                                     │                              │
└─────────────────────────────────────┼──────────────────────────────┘
                                      ▼ (Egress HTTPS Seguro)
              [ APIs Externas: Mercado Pago, Melhor Envio ]
```

### Princípios da Configuração de Redes:
1. **`varejomix-postgres` permanece 100% isolado:** Conectado unicamente à rede `varejomix_backend` (`internal: true`). Não possui acesso externo e a porta 5432 não é publicada.
2. **`varejomix-web` com Dupla Conexão:**
   * **Conexão 1 (`varejomix_backend`):** Acesso local de alta velocidade ao banco PostgreSQL pelo DNS `postgres:5432`.
   * **Conexão 2 (`varejomix_public`):** Acesso de saída à WAN para requisições HTTPS às APIs de pagamento (Mercado Pago) e cotação/etiquetas (Melhor Envio).

---

## 2. Gestão de Segredos sem Exposição em Runtime

### Como o Segredo é Injetado e Lido:
1. O arquivo `/opt/varejomix/infra/secrets/app_db_password` na VPS é montado via Docker Secret no contêiner em `/run/secrets/app_db_password`.
2. A aplicação Node.js (`src/lib/prisma.ts`) lê diretamente o arquivo `/run/secrets/app_db_password` em tempo de execução.
3. **Segurança Máxima:** A senha **não** é declarada em variáveis de ambiente, prevenindo vazamentos acidentais em comandos como `docker inspect varejomix-web` ou relatórios de diagnóstico.
4. **Tratamento de Caracteres Especiais:** A função `resolveDatabaseUrl()` aplica `encodeURIComponent()` na senha e no usuário, prevenindo falhas de parsing de URL.
5. **Menor Privilégio:** O contêiner de aplicação utiliza estritamente o usuário `varejomix_app`, que possui apenas permissões DML (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) e não tem privilégio administrativo nem DDL.

---

## 3. Gestão de Recursos (VPS KVM 1: 1 vCPU e 4 GB RAM)

Para operar de forma estável e segura:
* **`varejomix-web`:**
  * Limite de CPU: `0.8 vCPU` (garante que 20% do ciclo de CPU esteja sempre livre para o PostgreSQL e serviços essenciais do host).
  * Limite de Memória: `1024 MB` (1 GB).
  * Reserva de Memória: `256 MB`.
* **Margem do Sistema:** ~2.5 GB a 3 GB permanecem disponíveis para o PostgreSQL 17 (Shared Buffers, cache de disco), Nginx e sistema operacional.

---

## 4. Guia de Envio do Código e Primeiro Deploy na VPS

### Passo 1: Preparar o Diretório na VPS (Executar na VPS via SSH)
```bash
# 1. Garantir existência dos diretórios
sudo mkdir -p /opt/varejomix/app
sudo chown -R $USER:$USER /opt/varejomix/app
```

### Passo 2: Clonar ou Sincronizar o Código (Do computador local para a VPS)
```bash
# Opção A: Via Git (Recomendado)
cd /opt/varejomix/app
git clone <URL_DO_REPOSITORIO> .
git checkout feat/postgres-foundation

# Opção B: Via rsync (Direto do computador local)
# rsync -avz --exclude 'node_modules' --exclude '.next' ./ user@vps_ip:/opt/varejomix/app/
```

### Passo 3: Criar o Arquivo `.env` de Produção na VPS
No diretório `/opt/varejomix/app/.env`:
```bash
cat << 'EOF' > /opt/varejomix/app/.env
NEXT_PUBLIC_APP_URL=https://varejomix.com.br
NEXT_PUBLIC_SITE_NAME=VarejoMix
NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY=TEST-your-public-key
MERCADO_PAGO_ACCESS_TOKEN=TEST-your-access-token
MERCADO_PAGO_WEBHOOK_SECRET=your-webhook-secret
MELHOR_ENVIO_CLIENT_ID=your-client-id
MELHOR_ENVIO_CLIENT_SECRET=your-client-secret
MELHOR_ENVIO_TOKEN=your-token
MELHOR_ENVIO_SANDBOX=true
EOF
chmod 600 /opt/varejomix/app/.env
```

### Passo 4: Aplicar as Permissões no PostgreSQL (Apenas uma vez)
Antes de iniciar a aplicação, garanta que os privilégios mínimos do `varejomix_app` estejam aplicados:
```bash
docker exec -i varejomix-postgres psql -U varejomix_admin -d varejomix < /opt/varejomix/app/docs/database/01-roles-and-permissions.sql
```

### Passo 5: Construir e Iniciar o Contêiner da Aplicação
```bash
cd /opt/varejomix/app
docker compose build --no-cache
docker compose up -d
```

### Passo 6: Validar o Healthcheck e Conexão Local
```bash
# Verificar status do contêiner (deve constar como healthy)
docker compose ps

# Verificar logs de inicialização
docker compose logs -f web

# Testar resposta HTTP local no host
curl -I http://127.0.0.1:3000
```

---

## 5. Estratégia de Rollback

Se qualquer anomalia for detectada após o deploy:
```bash
cd /opt/varejomix/app

# 1. Parar a versão atual
docker compose down

# 2. Retornar ao commit anterior estável
git checkout <COMMIT_ANTERIOR>

# 3. Recompilar e subir
docker compose build
docker compose up -d
```
Como o banco e volumes são independentes, o rollback da aplicação ocorre em menos de 60 segundos sem risco aos dados do PostgreSQL.
