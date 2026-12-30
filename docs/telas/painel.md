# Painel da empresa

**Situação: composição B escolhida (T069) e construída em 30/12/2026 (T070, T143).** O que vale está em [Composição B, a escolhida](#composição-b-a-escolhida); a descrição da A fica como registro, e os critérios, estados, textos e limites valem para as duas.

[Composição A](prototipos/painel-a.html) · [Composição B](prototipos/painel-b.html) · Requisitos: RF-21; RN-17, RN-24 a RN-26, RN-37, RN-38, RN-42 e RN-44.

**Pergunta da tela:** qual obra precisa de mim?

## As duas composições

| | A: todas na mesma escala | B: uma obra por vez |
|---|---|---|
| Quem vem primeiro | A lista, com as obras que pedem atenção no alto | A primeira obra da fila, com o motivo em uma frase e a trena grande |
| Boa para | Comparar, achar a pior margem, ter muitas obras | Decidir e agir na mais urgente |
| Custo | Menos impacto à primeira vista | Compara mal: as trenas não ficam lado a lado |

**Por que eu tinha sugerido a A:** a RN-44 pede uma ordem e a RF-21 pede ordenar pela margem, o que só faz sentido numa lista. Ela também responde melhor ao SC-004 (achar a pior margem em 10 segundos) e aguenta 200 obras.

## Critérios de aceitação

1. Obras com atenção (RN-26) ou atraso (RN-38) aparecem antes das outras; em cada grupo, da menor para a maior margem projetada; sem valor contratado por último. Concluídas e canceladas não aparecem.
2. Toda obra com atenção diz o motivo e **qual etapa** o causou, com o valor ou os pontos.
3. A margem projetada está em todas as linhas. Quando ela já caiu, a prevista aparece embaixo.
4. Dá para ordenar tudo pela menor margem.
5. Cada linha mostra quando o progresso foi informado.
6. O gestor não vê o caixa nem conta que não seja a pagar de obra. O campo não tem painel.
7. Sem saldo inicial, o caixa mostra só o movimento do período e pede o saldo.

## Estrutura

Na moldura: a resposta como título ("3 obras pedem atenção"), a data e a ordem. Na folha, nesta sequência:

1. Obras que pedem atenção, sem subtítulo, porque o título da página já diz.
2. "4 em dia".
3. Contas vencidas: a pagar e a receber, cada grupo com o total.
4. Caixa dos próximos 30 dias, na faixa cimento que fecha a folha: saldo hoje + a receber − a pagar = saldo previsto. Embaixo, o que ficou fora da conta (RN-42).

**Linha de obra:** nome (abre a obra; a linha inteira é clicável), cliente e entrega · trena com "Feito" e "Custo", a data do progresso e os motivos · margem.

| Largura | O que muda |
|---|---|
| 1280 | Três colunas: nome de 12 a 19 rem, trena flexível, margem de 9 rem. Cabeçalho de colunas à vista |
| 768 | Nome e margem em cima, trena embaixo, na largura toda. "Margem projetada" volta para cada linha |
| 360 | Igual à de 768; a data do progresso desce para baixo dos motivos; a ordem ocupa a largura |

Espaços: `space-4` entre as linhas, `space-6` entre as colunas, `space-7` entre as seções.

## Estados

| Estado | O que mostra |
|---|---|
| Carregando | Título "Painel" e três linhas de esqueleto; nenhum número |
| Primeira vez | "Nenhuma obra ainda. Aprove um orçamento ou cadastre uma obra em andamento." com as duas ações |
| Todas em dia | Título "Nenhuma obra pede atenção"; a lista começa em "4 em dia" |
| 200 obras | Dez de cada grupo e "Mostrar mais 10" |
| Sem saldo inicial | Movimento do período e o convite para informar o saldo |
| Erro | O que não carregou, o código e "Tentar de novo" |
| Campo | "O painel não faz parte do seu acesso", com o caminho para Hoje |

## Textos

- Motivos: "{Etapa}: custo {valor} acima do previsto" · "{Etapa}: custo {n} pontos à frente do progresso" · "Entrega venceu há {n} dias".
- Margem sem contrato: "Sem valor contratado". Obra sem progresso: "Obra ainda não começou".
- Fora do caixa: "Fora da conta: {valor} a receber que já venceram e {valor} em diárias abertas."

Nome comprido quebra em linhas, sem cortar. Valores até R$ 999.999.999,99.

## Interação, foco e movimento

- A ordem é uma escolha entre duas opções, com setas no teclado. Ela fica no endereço, para voltar e compartilhar.
- O foco na linha contorna a linha inteira.
- Ao abrir: as trenas da primeira tela são puxadas em sequência curta. Nomes e números já estão no lugar.
- Ao tocar numa obra, a trena da linha cresce até a da tela da obra. Ao trocar a ordem, as linhas deslizam até o lugar novo. Tudo em [MOTION_GUIDELINES](../MOTION_GUIDELINES.md), seção 3.

## Composição B, a escolhida

A moldura passa a ser da obra em foco: contagem pequena, nome, motivo em frase, margem, trena da obra inteira, entrega embaixo do 100 e "Abrir obra". À direita (embaixo, no celular), a fila com até cinco nomes. Escolher outro nome leva a mesma trena até o valor dele. A folha tem as obras em dia em lista compacta, o caixa em pé e as contas vencidas.

## Como ficou no produto

- Os números, os motivos e a ordem vêm prontos de `GET /dashboard`; a tela só escreve a frase.
- "Atenção primeiro | Menor margem" fica no alto da moldura e no endereço (`?ordem=margem`). Na segunda, a fila tem todas as obras, da menor margem para a maior, com o número ao lado do nome, e a lista "em dia" some, porque já está na fila.
- A fila mostra cinco nomes; "Ver as outras 3" abre o resto ali mesmo.
- De cada lado das contas vencidas aparecem as cinco mais antigas, com o total de todas e o caminho para a lista.
- O gestor não recebe o caixa nem o que se tem a receber: os dois não existem na resposta.
- Empresa nova vê "Nenhuma obra ainda" com criar orçamento, cadastrar obra e convidar a equipe.

## Diferenças entre o protótipo e o produto

- Só a "Reforma do apartamento 302" abre; as outras não têm tela.
- Os valores são calculados na tela. No produto vêm prontos de `GET /dashboard`.

## Não informado

- Quantas obras uma empresa real tem em atenção ao mesmo tempo. O limite de dez por grupo é proposta.
- Se "comprometido" é entendido pelo público: entra no [teste da Régua](teste-regua.md).
