# Obras

**Situação: construída em 30/12/2026, na Fase 5 (T123, T124).** Segue a [visão geral aprovada](prototipos/obra.html) e os padrões de lista, formulário e diálogo. Requisitos: RF-11 a RF-14, RF-26, RF-38 e RF-39; RN-10 a RN-12, RN-14, RN-31, RN-38, RN-43 e RN-45.

| Tela | Endereço | Pergunta que responde |
|---|---|---|
| Lista | `/obras` | Quais andam e quanto cada uma já andou? |
| Visão geral | `/obras/{id}` | Como está esta obra? |
| Etapas | `/obras/{id}/etapas` | Quanto cada etapa avançou? |
| Aditivos | `/obras/{id}/aditivos` | O que mudou no contrato? |
| Alterações pedidas | `/obras/{id}/alteracoes` | O que o cliente pediu no caminho? |
| Acesso de campo | `/obras/{id}/acesso` | Quem do campo vê esta obra? |
| Obra nova | `/obras/nova` | Obra que já andava antes do ObraFlux |

## Regras de tela

1. A obra nasce do orçamento aceito, em "Iniciar obra". Repetir o clique abre a mesma obra (RN-11).
2. A lista mostra uma trena por obra, só com o serviço feito. O custo aparece na visão geral, na trena da obra e na de cada etapa.
   - A etapa que pede atenção (RN-26) fica vermelha e diz por quê. O aviso no alto leva até ela. Quem decide é o servidor.
   - "Até hoje" (recebido, pago, lucro realizado) é só de proprietário e administrador. "Até o fim" (contratado, custo, margem projetada) é de todo o escritório.
   - Todo número leva aos lançamentos que o formam. Custo sem etapa tem linha própria (RN-27).
   - Quando as parcelas não batem com o contrato, a tela diz quanto e para que lado (RN-45).
3. A situação muda em um diálogo que só oferece o que a obra permite agora, com a consequência de cada escolha (RN-43). Reabrir só aparece para proprietário e administrador.
4. O progresso é salvo quando a trena é solta. Se falhar, ela volta para o valor do servidor e a tela diz o motivo. Obra encerrada mostra a trena parada.
5. Custo e presença das etapas que vieram do orçamento não mudam em "Editar etapas": a tela diz que isso é aditivo ou supressão (RN-31).
6. Aditivo e supressão usam o editor de orçamento. Na supressão, cada etapa é escolhida entre as da obra, e os títulos viram "Valor a abater", "Custo que sai" e "Lucro que sai".
7. Pedido do cliente não muda o contrato. "Fazer aditivo" leva o pedido junto, e ele é dado por feito quando o aditivo é aceito.
8. O campo vê endereço, prazo, situação e as trenas. Nenhum valor existe na página nem na resposta da API.

## Estados

| Estado | O que mostra |
|---|---|
| Nenhuma obra | "Nenhuma obra ainda", de onde elas vêm e "Cadastrar obra" |
| Campo sem obra | "Nenhuma obra para você ainda. Peça a quem cuida das obras para liberar o seu acesso." |
| Sem etapas | "Nenhuma etapa ainda" e "Dividir em etapas" |
| Entrega vencida | Aviso na moldura e na linha da lista, com ícone e texto |
| Obra encerrada | Sem ações; aditivo ainda não respondido mostra ao cliente "A obra desta proposta já foi encerrada" |

## Movimento

Ao tocar numa obra, a trena da linha cresce até a da obra. Nas etapas, a trena segue o dedo sem atraso, de 5 em 5; o teclado anda de 1 em 1.
