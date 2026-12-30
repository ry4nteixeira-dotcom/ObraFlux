# Padrão: formulário

**Situação: proposta (T064), aguardando a sua aprovação (T067).** Amostra: [padrao-formulario.html](prototipos/padrao-formulario.html). Usado em cliente, obra, lançamento, convite e conta.

## Estrutura

- Uma coluna de até 32 rem, grupos por assunto com título.
- Rótulo sempre visível; "(opcional)" no que não é obrigatório. Sem asterisco.
- Uma ação principal. No celular os botões ocupam a largura; em formulário longo, ficam fixos acima da barra inferior.

## Estados

| Estado | O que acontece |
|---|---|
| Inválido | O servidor é quem decide (RNF-11). Cada erro aparece junto ao campo e o foco vai ao primeiro errado |
| Enviando | Botão travado com o verbo no gerúndio: não duplica (RNF-12) |
| Falha de rede | Aviso no topo; nada do que foi digitado se perde; o mesmo envio pode ser repetido |
| Sucesso | Aviso com o verbo no passado, ou a tela seguinte |
| Sem permissão | O formulário não aparece; a rota também recusa |

Criações levam um `id` gerado pela tela: repetir o envio dá `409 already_exists`, que a tela trata como sucesso.
