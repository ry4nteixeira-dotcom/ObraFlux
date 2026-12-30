# Padrão: diálogo

**Situação: proposta (T066), aguardando a sua aprovação (T067).** Amostra: [padrao-dialogo.html](prototipos/padrao-dialogo.html). Usado para remover, cancelar, gerar parcelas e fechar diárias.

## Estrutura

- Título em forma de pergunta, com o nome do que será afetado.
- Uma frase com a consequência.
- Botão com o verbo da ação (vermelho quando destrói) e um para desistir, que começa com o foco.
- Motivo obrigatório só quando o requisito pede (RF-16).

## Comportamento

- `<dialog>` modal: foco preso, Esc fecha sem agir, o foco volta ao botão que abriu.
- Enviando: botões travados. Erro: aparece dentro do diálogo, que continua aberto com o digitado.
- No celular sobe de baixo; com movimento reduzido, só aparece.
- Nunca para informar sucesso nem para formulários longos.
