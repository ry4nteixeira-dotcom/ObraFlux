# Apagar dados a pedido

SEC-20. Script: `backend/scripts/privacy.py`. Ensaiado só em banco de teste (30/12/2026).

## Antes

- Confirme que o pedido é de quem diz ser.
- **Não há como desfazer.** As cópias de segurança guardam os dados antigos por 30 dias; se recuperar uma cópia antiga, repita as exclusões feitas depois dela (a auditoria as lista, com ações `privacy.*`).

## Como

Na pasta `backend`, com `MIGRATION_DATABASE_URL` (papel dono do banco). Sem `--apply`, só mostra quantas linhas mudariam.

```bash
uv run python -m scripts.privacy client ID_DO_CLIENTE
```

```bash
uv run python -m scripts.privacy client ID_DO_CLIENTE --apply
```

| Pedido | Comando | O que acontece |
|---|---|---|
| Cliente de uma empresa | `client` | Nome, documento, contatos, endereço, observações, títulos, pedidos e textos das contas saem; o link da proposta para de abrir |
| Profissional | `worker` | Nome e telefone saem, também das contas do fechamento |
| Pessoa com conta | `user` | E-mail, nome e senha saem; o acesso acaba na hora. Recusado para quem é proprietário |
| Encerrar uma empresa | `company` | Apaga tudo da empresa; ficam a linha sem nome e o registro |

O ID de cliente e de profissional aparece no endereço da tela dele. Valores e datas ficam, para o histórico financeiro continuar certo.

**Não é trocado:** nomes de etapas, descrições de itens e condições do orçamento. São textos sobre o serviço; se alguém escreveu um nome neles, corrija na tela antes.
