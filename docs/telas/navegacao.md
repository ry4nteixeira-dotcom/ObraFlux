# Navegação

**Situação: proposta (T062), aguardando a sua aprovação (T067).** Construída no produto: todos os destinos desta página já existem. Amostra: [navegacao.html](prototipos/navegacao.html).

## Por largura

| Largura | Como navegar |
|---|---|
| Até 767 px | Barra inferior azul com até 5 itens: 4 destinos e "Mais", que abre um menu logo acima dela, perto do polegar |
| 768 px ou mais | Destinos na barra do topo; conta à direita |
| Dentro de uma obra | Lateral com as seções (recolhida até 1199 px); no celular, o menu "Seções da obra" |

Em 30/12/2026 a [visão geral da obra](prototipos/obra.html) passou a seguir esta página: destinos na mesma ordem e barra inferior azul, como nas outras telas. O endereço "Hoje" abre direto para o papel de campo.

## Por papel

| Destino | Proprietário e administrador | Gestor | Campo |
|---|:-:|:-:|:-:|
| Painel | ✓ | sem caixa | — |
| Hoje | — | — | ✓ |
| Obras | ✓ | ✓ | só as atribuídas |
| Orçamentos | ✓ | ✓ | — |
| Financeiro | ✓ | só contas a pagar de obra | — |
| Clientes e profissionais (em Mais) | ✓ | ✓ | — |
| Pessoas e dados da empresa (em Mais) | ✓ | — | — |
| Trocar de empresa e sair | ✓ | ✓ | ✓ |

A interface só mostra destinos que existem. Os quatro principais ficam à vista; clientes, profissionais, fechar diárias, pessoas, empresa, troca de empresa e sair ficam em "Mais", que no computador é o menu da conta.

## Regras

- A permissão é do servidor (SEC-09). Esconder um destino é só conforto; a rota recusa do mesmo jeito.
- Trocar de empresa limpa tudo o que estava na tela e no cache (RF-04).
- O endereço de cada tela pode ser aberto direto. Sem sessão, vai para entrar e volta para onde estava (só caminhos internos, SEC-24).
