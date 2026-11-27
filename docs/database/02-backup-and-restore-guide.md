# VarejoMix — Diretrizes de Backup, Recuperação de Desastres e RPO/RTO

**Ambiente de Produção:** Hostinger VPS KVM 1 (Ubuntu 22.04 LTS)  
**Banco de Dados:** PostgreSQL 17 (`varejomix-postgres`)  
**Data:** 12/11/2026  
**Status:** Documento Normativo e Operacional Auditado  

---

## 1. Princípios de Segurança e Realidade de Armazenamento

> [!WARNING]
> **Armazenamento Local e Mídias SSD:**
> 1. Armazenamento de backups exclusivamente na mesma máquina ou disco da VPS **não constitui proteção contra desastres**. Falhas no hipervisor KVM, corrupção de sistema de arquivos ou exclusão acidental inviabilizam a recuperação.
> 2. **Inadequação do comando `shred` em SSDs/NVMe:** Ferramentas tradicionais de sobrescrita como `shred -u` baseiam-se em substituição de blocos *in-place*. Em mídias modernas flash/SSD (com *Wear Leveling* e *Flash Translation Layer*) e sistemas de arquivos *Copy-on-Write* ou com *journaling* ativo (ex: ext4, Btrfs), a sobrescrita atinge novos blocos físicos, deixando os blocos originais intactos no chip NAND até que o *garbage collection/TRIM* atue. Portanto, a **única garantia de sigilo é a criptografia antes da gravação em disco**.

---

## 2. Métricas de Recuperação: RPO e RTO

A governança do e-commerce estabelece limites estritos de continuidade de negócios:

| Métrica | Definição | Meta Inicial (Fase 1) | Observações Críticas |
| :--- | :--- | :--- | :--- |
| **RPO** *(Recovery Point Objective)* | Volume máximo tolerável de perda de dados transacionais em caso de desastre. | **≤ 6 horas** *(via snapshots periódicos)* | **Limitação inerente ao `pg_dump`:** Qualquer transação (pedidos, pagamentos, cadastros) efetuada **após** o término do último dump será **irrecuperável** via snapshot frio. Para RPO próximo a zero (≤ 5 minutos), será necessário implantar arquivamento contínuo de WAL (*Write-Ahead Logging* / PITR) na Fase 2. |
| **RTO** *(Recovery Time Objective)* | Tempo máximo tolerável para reestabelecer o serviço após sinistro comprovado. | **≤ 45 minutos** | Inclui provisão de novo contêiner/instância, download do arquivo off-site e execução de `pg_restore`. |

---

## 3. Geração de Backup Consistente (`pg_dump -Fc`)

O utilitário oficial `pg_dump` deve ser utilizado com a opção `-Fc` (formato *custom* comprimido com catálogo interno de metadados), executado a partir da role administrativa `varejomix_admin`.

### Passo 3.1: Execução do Dump Consistente no Servidor
```bash
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="/opt/varejomix/backups"
mkdir -p "$BACKUP_DIR"

# Geração consistente do snapshot custom compactado
docker exec -e PGPASSWORD=$(cat /opt/varejomix/infra/secrets/postgres_password) \
  varejomix-postgres pg_dump \
  -U varejomix_admin \
  -d varejomix \
  -Fc \
  -v \
  -f "/tmp/varejomix_${TIMESTAMP}.dump"

# Cópia para o diretório de trânsito no host
docker cp varejomix-postgres:/tmp/varejomix_${TIMESTAMP}.dump "$BACKUP_DIR/"
docker exec varejomix-postgres rm "/tmp/varejomix_${TIMESTAMP}.dump"
```

---

## 4. Criptografia Pré-Armazenamento e Transferência Off-Site

Para proteger dados fiscais, de estoque e cadastrais contra acesso não autorizado no storage externo:

### Passo 4.1: Criptografia com Chave Pública Assimétrica
```bash
# Criptografia via Age ou GPG utilizando chave pública de recuperação
gpg --encrypt --recipient devops@varejomix.shop \
  --output "${BACKUP_DIR}/varejomix_${TIMESTAMP}.dump.gpg" \
  "${BACKUP_DIR}/varejomix_${TIMESTAMP}.dump"

# Remoção do arquivo sem criptografia
rm -f "${BACKUP_DIR}/varejomix_${TIMESTAMP}.dump"
```

### Passo 4.2: Envio para Storage Off-Site
> [!IMPORTANT]
> **Status de Homologação:** A integração com storage off-site (ex: Cloudflare R2 / AWS S3) está preparada em arquitetura, mas **NÃO deve ser declarada como ativa em produção** antes da validação de conectividade, credenciais seguras e simulação de download do bucket.

Comando planejado com Rclone:
```bash
rclone copy "${BACKUP_DIR}/varejomix_${TIMESTAMP}.dump.gpg" \
  remote-offsite:varejomix-backups/postgres-17/ \
  --fast-list --checksum
```

---

## 5. Procedimento de Restauração Segura (NÃO DESTRUTIVA)

> [!CAUTION]
> **PROIBIÇÃO DE RESTAURAÇÃO DESTRUTIVA NO BANCO ATIVO:**  
> Nunca execute `pg_restore --clean` diretamente sobre o banco de produção em operação. A restauração destrutiva direta pode agravar desastres em vez de contê-los.

O procedimento seguro exige **restauração prévia em banco descartável de validação**:

### Passo 5.1: Subir Ambiente de Validação Descartável
```bash
# Sobe uma instância efêmera isolada do PostgreSQL 17 sem vincular volumes da produção
docker run -d --name pg-validation-temp \
  -e POSTGRES_PASSWORD=temp_val_pass \
  -e POSTGRES_DB=validation_db \
  postgres:17-alpine
```

### Passo 5.2: Descriptografar e Restaurar no Banco Descartável
```bash
# Descriptografia do arquivo
gpg --decrypt "${BACKUP_DIR}/varejomix_${TIMESTAMP}.dump.gpg" > /tmp/validation_restore.dump

# Restauração no contêiner temporário
docker cp /tmp/validation_restore.dump pg-validation-temp:/tmp/
docker exec -e PGPASSWORD=temp_val_pass \
  pg-validation-temp pg_restore \
  -U postgres \
  -d validation_db \
  -v \
  /tmp/validation_restore.dump

rm -f /tmp/validation_restore.dump
```

### Passo 5.3: Validação de Integridade e Contagem de Dados
```bash
# Validação da contagem de tabelas e integridade estrutural
docker exec -e PGPASSWORD=temp_val_pass \
  pg-validation-temp psql -U postgres -d validation_db -c "
    SELECT table_name, (xpath('/row/cnt/text()', xml_count))[1]::text::int as total_rows
    FROM (
      SELECT table_name, query_to_xml(format('SELECT count(*) as cnt FROM %I', table_name), false, true, '') as xml_count
      FROM information_schema.tables
      WHERE table_schema = 'public'
    ) t;
"

# Destruição do contêiner de validação após a confirmação
docker stop pg-validation-temp && docker rm pg-validation-temp
```

### Passo 5.4: Intervenção em Produção (Apenas sob Desastre Comprovado e Autorização)
Caso a recuperação seja autorizada para produção:
1. Parar a aplicação: `docker compose stop web`.
2. Criar novo banco vazio limpo (ex: `varejomix_recovered`).
3. Restaurar o dump validado no novo banco.
4. Redirecionar a conexão da aplicação no `compose.yaml` para o banco recuperado.
5. Iniciar a aplicação web: `docker compose up -d web`.
