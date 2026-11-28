# VarejoMix V2 — Regras de Fluxo Git e Automação

## Repositório Oficial
- **Remote (`origin`):** `https://github.com/jrmarketing25/varejomix.git`
- **Branch principal:** `main`

## Regra Obrigatória de Commit e Sincronização
1. **Commit automático a cada nova atualização concluída:** ao finalizar qualquer etapa, correção ou funcionalidade neste repositório, validar o projeto (`npm run typecheck`, `npm run lint`, `npm run build` e `npm run validate:sql` quando aplicável) e criar imediatamente um commit descritivo com as alterações.
2. **Push automático para o GitHub:** o hook `.githooks/post-commit` envia automaticamente o novo commit para `origin/main`. Sempre confirmar ao final da entrega que `git status` está limpo e sincronizado com `origin/main`.
3. **Proteção de segredos:** **nunca** commitar `.env`, `.env.local`, chaves privadas (`*.key`, `*.pem`), `SUPABASE_SERVICE_ROLE_KEY`, tokens JWT ou credenciais reais. O hook `.githooks/pre-commit` bloqueia automaticamente qualquer tentativa.
4. **Preservação do contrato visual:** nunca alterar `referencias/` ou a identidade visual aprovada sem solicitação explícita.
