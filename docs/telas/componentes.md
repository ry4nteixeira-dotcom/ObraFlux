# Componentes

**Situação: proposta (T061), aguardando a sua aprovação (T067).** Amostra: [componentes.html](prototipos/componentes.html). Estilos: [componentes.css](prototipos/componentes.css) e [base.css](prototipos/base.css), só com tokens. Os que nasceram com as telas-chave (30/12/2026) estão em uso no [painel](painel.md), na [proposta](proposta-publica.md), no [editor](editor-orcamento.md) e em [Hoje](hoje.md).

Todo componente interativo tem alvo mínimo de 44 px, foco visível de 2 px (azul na folha, branco na moldura) e efeito de sobre só com mouse.

| Componente | Variantes | Estados | Teclado e leitor de tela |
|---|---|---|---|
| Botão | principal, secundário, discreto, perigo; na moldura | padrão, sobre, foco, pressionado, desabilitado, enviando (`aria-busy`) | Enter e espaço; o texto é o verbo |
| Link de ação | — | padrão, foco | Quando a ação não merece um botão |
| Campo | texto, e-mail, senha, área, número | vazio, preenchido, foco, inválido, desabilitado | Rótulo sempre visível; erro ligado por `aria-describedby` |
| Seletor | nativo | como o campo | O do sistema, que funciona melhor no celular |
| Data | nativa | como o campo | O do sistema |
| Dinheiro | com "R$" | como o campo | `inputmode="decimal"`; o valor vai como texto |
| Quantidade | até 4 casas | como o campo | `inputmode="decimal"` |
| Caixa de seleção | — | marcada, desmarcada, foco | Nativa; o rótulo inteiro é clicável |
| Diálogo | decisão, decisão com motivo | aberto, enviando, erro | `<dialog>`: foco preso, Esc fecha; no celular sobe de baixo |
| Painel lateral | do lado, no computador; de baixo, no celular | aberto, fechado | No computador a lista atrás continua clicável; no celular prende o foco. Esc fecha, e o foco volta a quem abriu |
| Escolha | 2 a 4 opções à vista | escolhida, foco, neutra | Botões de rádio de verdade: setas trocam |
| Contador | de meia em meia diária | no zero, no limite | Dois botões com nome próprio; o valor é lido no grupo |
| Aviso que passa | com "Desfazer" | — | `role="status"`; some em 8 s, e a ação que ele desfaz ainda não foi salva |
| Menu | conta, "Mais" | aberto, fechado, item atual | `popover` nativo: Esc e toque fora fecham. Nasce junto do botão que o abriu, em cima ou embaixo |
| Aviso | neutro, sucesso, erro | — | `role="status"` ou `role="alert"`, sempre com ícone e texto |
| Abas | links | atual, foco | São endereços: voltar do navegador funciona |
| Lista | linhas; no celular, empilhada | carregando, vazia, vazia por filtro, erro, sem permissão | Lista ou tabela de verdade |
| Paginação | anterior e próxima | desabilitado nas pontas | `nav` com nome |
| Situação | ativo, esperando, problema | — | Ícone e palavra |
| Estado vazio | primeira vez, filtro, sem permissão | — | Título, uma frase e a ação |
| Esqueleto | — | — | Sem animação; um `role="status"` avisa que carrega |
| Régua | obra, etapa, lista | ver [DESIGN_SYSTEM §1](../DESIGN_SYSTEM.md#1-ideia-central) | Números e frase sempre em texto |
| Régua que se puxa | só progresso, até 100 | parada, puxando, desabilitada | Um campo de faixa de verdade: setas de 1 em 1; o dedo, de 5 em 5 |
| Divisa do preço | custo e lucro | parada, puxando, desabilitada | Campo de faixa, de 0,1 em 0,1; os três campos ao lado fazem o mesmo |
| Resumo de valores | em pé, deitado | — | `dl` com o sinal da conta |
| Valor recalculado | — | acende e se apaga | O número troca na hora, sem contagem |

A interface usa os elementos nativos onde eles bastam (`dialog`, `popover`, `select`, data). O Base UI entra quando um comportamento não existir no navegador.
