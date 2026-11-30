# VarejoMix V2 — Plano Real de Publicação Next.js e Rollback

## 1. Diagnóstico do Ambiente Atual
- **Backend Supabase operacional:** HospedeAqui (`https://varejomix.ecee0f1d.vps.hospedeaqui.cloud`, PostgreSQL `15.8` no contêiner `hospedeaqui-0088dcc3-4d8d-40e3-a1a0-8eb6fe62af14-db`). Migrations `0001`–`0008` aplicadas e bucket `catalog-media` ativo.
- **Aplicação Next.js (`15.5.29`):** ainda **não implantada** em produção.
  - Verificado via SSH em `thinkpadstore-vps`: a VPS executa exclusivamente os dois stacks Supabase (`hospedeaqui-0088dcc3-*` e `hospedeaqui-7e5dd90e-*`) e os proxies (`hospedeaqui-proxy`, `dokploy-traefik`), sem aplicação Next.js publicada e sem arquivos locais de Vercel/Docker (`Dockerfile`/`docker-compose.yml`/`.vercel`) no repositório.
  - A VPS atual possui `4 GB` de RAM total (`~1,3 GiB` disponível); `npm run build` dentro dela é **proibido** pelo risco de saturação/impacto nos bancos Supabase.
- **Repositório GitHub:** `https://github.com/jrmarketing25/varejomix.git` (branch de trabalho atual: `feat/admin-commercial-catalog-and-inventory`).

---

## 2. Destinos Recomendados para Publicação do Next.js (Escolher antes do Deploy)

### Opção A — Vercel (Recomendada pela isolação zero-risco do Supabase)
- Conecta diretamente ao repositório GitHub (`main` após merge controlado da feature branch).
- Executa `npm run build` e serve SSR/Server Actions/API Routes com HTTPS automático, zero disputa de RAM/CPU com os contêineres PostgreSQL da HospedeAqui e rollback instantâneo via histórico de deployments.

### Opção B — Servidor Node/Docker Dedicado (ou Dokploy com Build Externo)
- Caso deseje publicar em infraestrutura própria (VPS dedicada de aplicação ou Dokploy apontando para imagem pré-construída fora da VPS do Supabase):
  - Configurar `Memória <= 1024 MB` caso compartilhe host com outros serviços e nunca sobrescrever redes ou volumes dos stacks `hospedeaqui-*`.

---

## 3. Variáveis de Ambiente Obrigatórias no Servidor de Aplicação
Configurar exclusivamente no painel de variáveis do ambiente de produção (nunca no repositório):

| Variável | Escopo | Obrigatória | Observação |
| :--- | :--- | :---: | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Público + Servidor | Sim | `https://varejomix.ecee0f1d.vps.hospedeaqui.cloud` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Público + Servidor | Sim | Chave `anon` da instância HospedeAqui |
| `SUPABASE_SERVICE_ROLE_KEY` | **Exclusiva Servidor** | Sim | Nunca prefixar com `NEXT_PUBLIC_` |
| `ADMIN_BOOTSTRAP_SECRET` | **NÃO DEFINIR** | Não | Manter removida após conclusão permanente do bootstrap |

---

## 4. Procedimento Seguro de Publicação
1. **Sincronizar Git após aprovação:** revisar diff final, mesclar `feat/admin-commercial-catalog-and-inventory` em `main` e confirmar push em `origin/main` (sem `--force`).
2. **Validar build pré-deploy:** `npm run validate:sql`, `npm run typecheck`, `npm run lint`, `npm run build` e `npm run verify:remote`.
3. **Publicar no destino escolhido:** apontar domínio/URL temporária HTTPS para a aplicação Next.js sem alterar o DNS de `varejomix.ecee0f1d.vps.hospedeaqui.cloud`.
4. **Smoke test pós-deploy na URL HTTPS publicada:**
   - `GET /` (`HTTP 200`, 13 seções íntegras, zero erros de console).
   - `GET /produtos` (`HTTP 200`, zero exposição de `cost_cents`).
   - `GET /admin` sem sessão (`HTTP 307` -> `/admin/login`).
   - `GET /api/admin/products` sem sessão (`HTTP 401` + `Cache-Control: no-store`).
   - Login real do proprietário em `/admin/login`, validação de `/admin` -> `/admin/categorias` -> `/admin/marcas` -> `/admin/produtos` -> `/admin/estoque` -> logout.

---

## 5. Plano de Rollback
- **Aplicação Next.js:**
  - **Vercel:** promover imediatamente o deployment anterior estável no painel (*Instant Rollback*).
  - **Docker / Node dedicado:** reverter para a tag/imagem Docker anterior ou commit `git checkout <commit-anterior>` e reiniciar o processo sem tocar no banco.
- **Banco de Dados (PostgreSQL HospedeAqui):**
  - Backup pré-0008 validado preservado em `/opt/varejomix-v2/backups/varejomix_pre_m08_20261130_200037Z.dump` (`SHA-256: 0122df93cb0341ed2d2830fdb8b3f4c8c75326f4954399e07e3c0135393ca20b`).
  - Se o rollback ocorrer apenas na camada Next.js após dados reais gravados, **não restaurar** dump antigo do banco (migrations `0001`–`0008` são retrocompatíveis).
