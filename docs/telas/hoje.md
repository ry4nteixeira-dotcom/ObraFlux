# Hoje, do papel de campo

**Situação: composição B escolhida (T081) e construída em 30/12/2026 (T082, T137).** O que vale está em [Composição B, a escolhida](#composição-b-a-escolhida); a descrição da A fica como registro, e os critérios, estados, textos e limites valem para as duas.

[Composição A](prototipos/hoje-a.html) · [Composição B](prototipos/hoje-b.html) · Requisitos: RF-13, RF-18, RF-29 e RF-39; RN-12, RN-20, RN-35, RN-41 e RN-43; RNF-12.

**Pergunta da tela:** quem trabalhou e quanto avançou? Quem usa é o encarregado, na obra, com pressa, sol e internet ruim.

## As duas composições

| | A: equipe primeiro | B: etapa primeiro |
|---|---|---|
| Ordem | Quem trabalhou, depois quanto avançou | Cada etapa com a trena dela e a equipe dela |
| Marcar | Um toque para todos; depois, os que fugiram da regra | Meia diária por toque, em cada etapa |
| Boa para | A maioria trabalhou o dia inteiro na mesma etapa | A equipe se divide entre etapas todo dia |

**Por que eu tinha sugerido a A:** "Todos com 1 diária" e "Salvar o dia" resolvem o dia comum em dois toques, o que cabe com folga nos 30 segundos do SC-003.

## Critérios de aceitação

1. Nenhum valor em dinheiro existe na página, nem escondido. No produto, a API também não manda.
2. Só aparecem as obras atribuídas à pessoa. Uma obra só: o nome, sem lista para escolher.
3. Os atribuídos à obra vêm na lista; os outros profissionais entram por "Adicionar profissional" (RN-35).
4. Cada pessoa tem 0, ½, 1 ou 1½ diária na obra, somando as etapas. Passar de 1½ não é possível, e a tela diz por quê (RN-20).
5. Quem já tem diária em outra obra no mesmo dia recebe um aviso, sem bloquear e sem dizer qual obra (RN-41).
6. Obra pausada não recebe diária (RN-43).
7. O progresso é informado puxando a trena. A tela lembra o valor anterior e a data.
8. Sem internet, nada do que foi marcado se perde, e salvar de novo não duplica.

## Estrutura

Na moldura: "Hoje", o dia e a obra. Na folha:

1. **Quem trabalhou:** "Todos com 1 diária", a etapa do dia, uma linha por pessoa com a escolha de quatro opções e "Dividir", para quem trabalhou em mais de uma etapa.
2. **Quanto avançou:** uma trena por etapa.
3. Preso embaixo: o resumo do que vai ser salvo ("2,5 diárias e Alvenaria em 45%") e "Salvar o dia".

| Largura | O que muda |
|---|---|
| 1280 | Equipe e avanço lado a lado, 7 para 5 |
| 768 | Uma coluna; a escolha fica à direita do nome |
| 360 | A escolha desce e ocupa a largura; a barra de salvar fica acima da navegação |

Alvos de 48 px nas escolhas e botões desta tela, acima do mínimo de 44.

## A trena que se puxa

- Escala de 0 a 100 na largura toda: sem custo, não há o trecho reservado até 120.
- O dedo leva a boca da trena, sem atraso, de 5 em 5. Dá para tocar direto no lugar.
- O corpo preto mostra o número e dois traços, que dizem que dá para pegar.
- Rolar a página com o dedo em cima dela não muda o valor.
- No teclado, as setas andam de 1 em 1.
- Embaixo: "Sem mudança desde 27/12/2026" ou "Estava em 40%, em 27/12/2026".

## Estados

| Estado | O que mostra |
|---|---|
| Nada marcado | "Nada marcado ainda", com o botão travado |
| Salvando | Botão travado, "Salvando…" |
| Salvo | "Salvo às 16:42" e "Tudo salvo". Mexer de novo libera o botão |
| Sem conexão | "Sem conexão: o dia não foi salvo. O que você marcou continua aqui. Quando a internet voltar, salve de novo." |
| Sem equipe | "Ninguém foi atribuído a esta obra. Adicione quem trabalhou hoje." |
| Obra pausada | "Esta obra não recebe diária enquanto estiver pausada. Se a equipe trabalhou hoje, fale com quem cuida da obra." |
| Nenhuma obra | "Nenhuma obra para você ainda. Peça a quem cuida das obras para liberar o seu acesso." |
| Carregando, erro | Como no padrão |

## Como salva

Um botão, dois envios: as diárias num pedido só (`POST /work-logs/batch`, RF-18) e o progresso de cada etapa que mudou (RF-13). Se um falhar, a tela diz qual parte ficou, e o botão envia só ela. Cada diária leva um `id` da tela, então repetir não duplica.

Diárias já salvas no dia aparecem preenchidas e podem ser corrigidas por quem as criou, enquanto não fechadas. Fechada, a linha mostra a situação e não se edita.

## Composição B, a escolhida

Uma etapa aberta por vez, com a trena em cima e a equipe embaixo, cada pessoa com − e +. O − e o + andam de meia em meia diária; quem já tem diária em outra etapa mostra quanto. Não precisa de "Dividir".

## Como ficou no produto

- O escritório usa a mesma tela, a partir da obra ("Registrar o dia" e "Registrar diária"), com a obra e o dia no endereço.
- O envio das diárias diz quanto **deve ficar** em cada etapa. Por isso repetir não duplica, e não foi preciso um `id` por diária.
- Em dia passado a trena não aparece: o progresso é sempre o de hoje.
- Diária já fechada, ou registrada por outra pessoa, mostra o valor e o porquê, sem os botões.
- Obra sem etapas mostra um bloco só, "Obra inteira".
- Trocar de dia, de obra ou de tela com marcas não salvas pergunta antes.

## Diferenças entre o protótipo e o produto

- O horário de "Salvo às" é fixo.
- A diária fechada, que não se edita, está descrita aqui, mas não foi desenhada.
- Trocar de obra ou de dia não muda os dados.

## Não informado

- Decidido em 30/12/2026: o encarregado registra o dia de hoje e até 7 dias para trás. Quem administra ou gerencia registra qualquer dia já passado.
- Como a tela se comporta com luva ou dedo molhado: só num aparelho de verdade.
