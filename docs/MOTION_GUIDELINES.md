# Movimento

Base: a filosofia de Emil Kowalski, lida na [skill original](https://github.com/emilkowalski/skills) em 29/12/2026. Os valores são adotados daqui, mesmo que a skill não esteja instalada.

**Revisto em 30/12/2026**, a seu pedido: "animações simples, mas que fazem o site parecer caro". Mudaram a abertura das telas, a troca de tela e a ordenação, que antes não se moviam. A revisão aguarda a sua aprovação junto com as telas-chave (T085).

## 0. O gesto do ObraFlux

**A trena é puxada.** É o único movimento que chama atenção, e quase tudo nasce dele:

| Onde | O que acontece |
|---|---|
| Abrir uma tela | A fita sai do gancho e para na leitura, levando o corpo da trena junto. Quando ela está parando, a hachura sai da boca e o risco do custo é traçado |
| Tocar numa obra do painel | A trena da linha cresce e vira a trena da obra |
| Trocar a obra em foco | A mesma trena vai do valor de uma até o da outra |
| Informar o progresso | A pessoa puxa a trena com o dedo |
| Abrir o app | A trena da marca é puxada, uma vez por visita |

O outro material é o papel: a **folha** desliza sobre a moldura, que fica parada. O que parece caro é a contenção: um gesto por tela, curva forte, fim curto e nada balançando. Números e textos já nascem no lugar.

## 1. Antes de animar

1. **Com que frequência acontece?** Mais de 100 vezes por dia, ou iniciado pelo teclado: não anima. Dezenas: quase imperceptível. Ocasional: animação padrão. Raro: pode encantar.
2. **Qual é o propósito?** Retorno, orientação espacial, mudança de estado, evitar salto ou explicar. Sem propósito nomeado, não anima.
3. **É dado que a pessoa está lendo?** Então não se move por estilo. Valores financeiros não fazem contagem animada.

## 2. Tokens

```css
--ease-out: cubic-bezier(0.23, 1, 0.32, 1);
--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);
--dur-hover: 120ms;
--dur-press: 140ms;
--dur-small: 160ms;
--dur-menu: 200ms;
--dur-panel: 280ms;
--dur-dialog: 240ms;
--dur-toast: 220ms;
--dur-exit: 180ms;        /* saída de diálogo, aviso e painel */
--dur-menu-exit: 150ms;
--dur-screen: 260ms;      /* a folha, na troca de tela */
--dur-tape-row: 560ms;    /* puxar a trena de uma linha */
--dur-tape: 800ms;        /* puxar a trena da obra inteira e a da marca */
--dur-fresh: 900ms;       /* o realce do valor que mudou se apaga */
--dur-rare: 600ms;        /* teto do momento raro */
```

## 3. Catálogo permitido

| Elemento | Propósito | Propriedades | Entrada / saída | Interrupção |
|---|---|---|---|---|
| Botão pressionado | Retorno | `scale(.97)` | 140 ms | Transição CSS |
| Menu e seletor | Origem espacial | Opacidade e escala desde .96, a partir do gatilho | 200 / 150 ms | Reverte do ponto atual |
| Escolha entre poucas opções | Mudança de estado | `translateX` da marca até a escolhida | 160 ms | Transição CSS |
| Diálogo | Evitar salto | Opacidade e escala desde .97; no celular, sobe de baixo. O fundo escurece junto | 240 / 180 ms; no celular, 280 | Reverte |
| Painel lateral | Origem espacial | `translateX`; no celular, `translateY` | 280 / 180 ms, curva de gaveta | Reverte |
| Aviso | Retorno | `translateY` | 220 / 180 ms | Transição, nunca keyframes |
| Régua ao abrir a tela | Explicar a leitura | `clip-path` da fita, `translateX` da boca e do corpo, `clip-path` da hachura e do risco | 800 ms na obra inteira, 560 nas linhas, com 70 ms ou menos entre uma e outra | Não bloqueia: tudo já é clicável |
| Régua após atualizar progresso | Mostrar a mudança | `clip-path` da fita e `translateX` da boca; `scaleX` esticaria os números impressos | 280 ms | Continua do valor atual |
| Régua puxada com o dedo | Manipulação direta | As mesmas, sem transição: a trena é o dedo | 0 ms | Se o navegador tomar o gesto para rolar, ela volta |
| Troca de tela | Orientação espacial | A folha desliza e muda de tamanho; o texto antigo sai antes de o novo entrar; moldura, marca e trena só vão de um lugar ao outro | 260 ms | Transição de página do navegador |
| Trocar a ordem do painel | Mostrar para onde cada obra foi | As linhas deslizam até o lugar novo; o resto da tela não pisca | 260 ms | Transição de página do navegador |
| Etapa que abre e fecha | Evitar salto | Altura | 240 ms | Reverte |
| Valor recalculado | Achar o que mudou | Fundo que se apaga; o número troca na hora | 900 ms | Recomeça; puxando a divisa, não acende |
| Orçamento aceito pelo cliente | Momento raro | O nome é escrito sobre a linha enquanto ela é riscada, o visto fecha o gesto e a data aparece | Até 600 ms | Não bloqueia a leitura |

**Uma vez por tela.** A abertura da trena vale só para o que já está na primeira tela e não se repete ao voltar, filtrar, ordenar ou carregar mais.

**Não anima:** filtros, abas, busca, digitação, totais e carregamento de tabela. Nenhum número faz contagem.

CSS resolve toda a lista; a troca de tela usa a transição de página do navegador (`viewTransition` do React Router) e, sem suporte, acontece na hora. A tela nova só aparece depois de montada: no app, as telas são carregadas antes; nos protótipos, `prototipo.js` vem no `<head>` com `defer blocking="render"`. Os dois gestos de arrastar (a trena e a divisa do preço) são poucas linhas com eventos de ponteiro. A biblioteca `motion` continua fora.

A tela seguinte é baixada antes, com o navegador parado, para a folha deslizar até ela pronta, e não até um "Carregando". O próprio "Carregando" só aparece se a espera passar de 280 ms.

## 4. Parallax

### Onde

Somente na **landing**: no hero e em, no máximo, mais uma seção que explique o produto (hoje, a dos três passos). Nunca no app logado nem na proposta pública, onde se lê e se decide sobre dinheiro.

### Conceito

A profundidade deve contar algo: a obra em camadas, do orçamento ao resultado.

| Seção | Camada | Conteúdo | Deslocamento no computador |
|---|---|---|---:|
| Abertura | Fundo | Maquete 3D da obra | 64 px |
| Abertura | Meio | Escala da Régua (só no computador) | 32 px |
| Abertura | Frente | Margem e tela real do produto | 12 px |
| Passos | Tela | Tela real do produto | 32 px |
| Passos | Peça | Peça 3D da obra, na frente da tela | 56 px, no sentido contrário |
| Todas | Texto e botão | — | **0 px** |

No celular, a metade (pedido de 31/12/2026).

### Parede em blocos

Na seção das contas, a alvenaria em 100 blocos se monta uma vez, quando aparece: 40 assentados, 32 em hachura vermelha e os riscos do que falta. Não é ligada à rolagem. O three.js (`landing/parede.js`) só é baixado perto da hora e só desenha durante a montagem. Os blocos são assentados um a um (31/12/2026): os primeiros devagar, depois o ritmo aperta, e a trena anda nos mesmos tempos. Com movimento reduzido, sem WebGL, sem script, em aparelho que não acompanha ou se a pessoa já estiver olhando quando o 3D ficar pronto, fica a imagem parada, gerada da mesma cena (`docs/landing/`).

### Limites

- Até 3 camadas por seção, só no eixo vertical, só `transform`.
- Texto e chamadas não se movem e nunca ficam sobre área de contraste variável.
- Sem sequestro de rolagem, sem rolagem suave por JavaScript, sem seção presa.
- Implementação: GSAP com ScrollTrigger, servido pela própria landing (`landing/vendor/`), liberado em 30/12/2026 só para ela. Sem script, a página fica estática e completa.
- Deslocamento reservado no layout, para CLS zero.
- Entradas, uma vez, em três níveis (pedido de 30/12/2026): forte na promessa, na margem, na trena e no aviso; médio em títulos de seção, telas e convite final; leve em textos, cabeçalho e rodapé. Na landing, o texto também entra em movimento. Saem com movimento reduzido. Nenhum número faz contagem.
- A abertura da landing é CSS (31/12/2026): começa no primeiro desenho da página, sem esperar script e sem esconder o que já apareceu. O botão surge nos primeiros 100 ms; a maquete é montada fiada por fiada (`landing/topo.js`, 31/12/2026) e termina na imagem pronta; a imagem espera o 3D por no máximo 2,2 s e aparece sozinha sem WebGL, com movimento reduzido ou sem script. Uma entrada por bloco: a margem não entra de novo dentro do próprio cartão.
- Nas contas, a trena e a parede contam a mesma coisa. No computador, lado a lado, a fita anda junto com os blocos; no celular, cada uma entra quando é vista.
- Sem quique: a curva é `--ease-out` e as durações são as dos tokens.
- Three.js também está liberado na landing: a parede em blocos (31/12/2026). As imagens 3D são geradas antes, em `docs/landing/`.

### Celular e movimento reduzido

- O efeito só liga com `(prefers-reduced-motion: no-preference)`. O padrão é estático, então falhar significa ficar sem efeito.
- No celular, a escala de fundo sai e o deslocamento cai pela metade.

## 5. Movimento reduzido no app

Reduzido não é zero: opacidade continua, deslocamento e escala saem. A trena aparece no valor, sem ser puxada; puxá-la com o dedo continua funcionando, porque quem move é a pessoa. Toda mudança de estado também tem texto, cor ou ícone.

## 6. Critérios de revisão

- Propriedades nomeadas; nunca `transition: all`, `ease-in` ou `scale(0)`.
- `:hover` com movimento apenas em `(hover: hover) and (pointer: fine)`.
- Elemento fechado não recebe foco nem clique.
- Interromper no meio não causa salto.
- Sem quadro longo em celular intermediário com CPU limitada em 4×.
- Conferir em velocidade reduzida e de novo no dia seguinte.
