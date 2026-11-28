# VarejoMix V2 — Plano de Backup Externo Criptografado (HospedeAqui)

**Escopo Exclusivo:** Contêiner `hospedeaqui-0088dcc3-4d8d-40e3-a1a0-8eb6fe62af14-db` (banco `postgres`, stack VarejoMix).  
**Regra de Isolamento:** Nunca incluir dumps, secrets ou configurações do segundo stack Supabase (`hospedeaqui-7e5dd90e-*`).

---

## 1. Situação Atual Auditada

| Item | Estado Atual | Observação |
| :--- | :--- | :--- |
| **Backup pré-migration na VPS** | Concluído e íntegro | `/opt/varejomix-v2/backups/varejomix_pre_m01_20261128_213135Z.dump` (`215.537` bytes, modo `600`, SHA-256 `21cd684507a53b05c01c65d639d09f70652eb7a245afc87be334aeb173f80b27`). |
| **Teste real de restauração (`pg_restore`)** | Validado com `exit code 0` | Testado em contêiner descartável local `supabase/postgres:15.8.1.085` com `--no-owner --no-acl --exit-on-error` (usando `supabase_admin` apenas no ambiente descartável). |
| **Ferramentas de criptografia na VPS** | `gpg` e `openssl` instalados | `/usr/bin/gpg` e `/usr/bin/openssl` presentes na VPS. |
| **Ferramenta / destino off-VPS (`rclone`)** | **Pendente de provisionamento** | `rclone`, `aws`, `s3cmd`, `restic` e `borg` ainda não instalados na VPS; nenhum bucket externo configurado ainda. |

---

## 2. Arquitetura Alvo de Backup Externo Criptografado

1. **Geração local isolada (`umask 077`):**
   - Executar `docker exec hospedeaqui-0088dcc3-4d8d-40e3-a1a0-8eb6fe62af14-db pg_dump -U postgres -d postgres -Fc` direcionando para diretório local restrito `/opt/varejomix-v2/backups/` (`chmod 700 root:root`).
   - Gerar checksum SHA-256 (`.sha256`) e validar o catálogo interno com `pg_restore --list` antes da criptografia.
2. **Criptografia assimétrica antes do envio:**
   - Criptografar o arquivo `.dump` e o `.sha256` com chave **pública** GPG dedicada de recuperação (`gpg --batch --yes --trust-model always --encrypt --recipient <KEY_FINGERPRINT>`), gerando `*.dump.gpg`.
   - **A chave privada de descriptografia permanece offline fora da VPS** (armazenada em cofre de senhas/HSM do operador), impedindo que um eventual comprometimento da VPS dê acesso histórico aos backups off-site.
   - Remover imediatamente o `.dump` em texto claro (`rm -f`) após confirmar a geração e tamanho válido do `.dump.gpg`.
3. **Transferência off-VPS (`rclone`):**
   - Armazenar credenciais do bucket exclusivamente em `/etc/varejomix-backup/rclone.conf` (`chown root:root`, `chmod 600`), **nunca** no repositório Git.
   - Destino recomendado: bucket S3-compatível privado com **Object Versioning** e **Block Public Access** ativados (ex.: Cloudflare R2, Backblaze B2 ou AWS S3).
   - Executar cópia com verificação de integridade (`rclone copy ... --checksum`).
4. **Template versionado sem credenciais:**
   - Modelo de referência disponível em [backup-varejomix-offsite.sh.example](file:///d:/Projetos%20de%20IA/VarejoMix%20V2/scripts/ops/backup-varejomix-offsite.sh.example).

---

## 3. Política de Retenção e RPO / RTO

| Camada | Frequência | Retenção Mínima | Destino |
| :--- | :--- | :--- | :--- |
| **Snapshots pré-migration** | Antes de toda migration DDL | **90 dias** | Local (`/opt/varejomix-v2/backups`, máx. 3 recentes) + Bucket off-VPS |
| **Backup diário automatizado** | Diário (madrugada UTC, baixo tráfego) | **14 dias** | Bucket off-VPS criptografado (`daily/`) |
| **Backup semanal consolidado** | Semanal (domingo) | **8 semanas** | Bucket off-VPS criptografado (`weekly/`) |
| **Backup mensal auditado** | Mensal (dia 1) | **12 meses** | Bucket off-VPS criptografado (`monthly/`) |

- **RPO inicial:** até 24h na pré-operação (reduzir para `<= 6h` ao iniciar vendas reais em produção).
- **RTO alvo:** `<= 45 minutos` (provisionamento de contêiner PG `15.8`, descriptografia e `pg_restore`).
- **Cuidado com a VPS 4 GB (`3.9 GiB` RAM / ~70% swap):** agendar o `pg_dump` em horário de menor carga e limitar concorrência de compactação/envio (`--transfers=1 --checkers=2` no `rclone`) para não pressionar memória dos dois stacks Supabase ativos.

---

## 4. Rotina Periódica de Teste de Restauração

Backup não testado não é backup confiável. O protocolo exige ensaio **mensal** (e obrigatório antes de qualquer migration grande):

1. Selecionar o backup criptografado mais recente do bucket off-VPS (`.dump.gpg` + `.sha256`).
2. Descriptografar apenas em ambiente isolado de homologação (estação segura ou contêiner descartável, nunca na produção ativa).
3. Subir contêiner descartável `supabase/postgres:15.8.1.085` sem portas públicas expostas.
4. Executar `pg_restore -U supabase_admin -d restore_test --no-owner --no-acl --exit-on-error <arquivo.dump>` exigindo **`exit code 0`**.
5. Validar contagem de tabelas (`10` em `public`, `20` em `auth`, `10` em `storage`), schema `private` e funções transacionais.
6. Destruir imediatamente contêiner, volume e arquivo temporário descriptografado, registrando data, hash testado e resultado no log operacional.

---

## 5. Checklist para Ativação Futura (Quando Autorizado)

- [ ] Provisionar bucket privado off-VPS com versionamento habilitado e credencial de menor privilégio (`PutObject` / `ListBucket` restrito ao prefixo `varejomix/`).
- [ ] Gerar par de chaves GPG de backup offline; importar apenas a **chave pública** na VPS.
- [ ] Instalar `rclone` na VPS e configurar `/etc/varejomix-backup/rclone.conf` (`chmod 600`).
- [ ] Instalar script derivado de `backup-varejomix-offsite.sh.example` em `/opt/varejomix-v2/scripts/backup-offsite.sh` (`chmod 700`).
- [ ] Executar primeiro backup + upload real + ensaio de download/descriptografia/restore com `exit code 0`.
- [ ] Ativar `systemd timer` ou `cron` diário com alerta de falha.
