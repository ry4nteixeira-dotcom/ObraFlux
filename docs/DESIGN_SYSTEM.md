# Design system

**Situação: direção aprovada em 30/12/2026** (T059); componentes, padrões e telas-chave ainda são proposta (T067, T085). As telas: [índice dos protótipos](telas/prototipos/index.html). É a terceira direção, de 29/12/2026. A primeira seguiu o modelo que você enviou; a segunda tirou os cartões, por causa da "cara de IA"; esta refaz o visual inteiro, a seu pedido. Do modelo ficam a barra de cima, a lateral e o azul. Exemplos: [visão geral da obra](telas/prototipos/obra.html) e [amostra](telas/prototipos/amostra.html).

## 1. Ideia central

Uma obra se controla comparando o que foi marcado com o que foi medido. O elemento próprio do ObraFlux é a **Régua**, desenhada como uma trena puxada sobre a obra.

```text
          ┌─────┐
          │ 40% │ do serviço feito
┃▒▒10▒▒20▒▒30▒▒40█╱╱╱╱╱╱│─────┴─────┴─────┴── 100 │
                        ▲
                        59% do custo previsto já comprometido
```

| Parte | O que diz |
|---|---|
| Gancho | O zero |
| Fita amarela | O serviço feito. Termina na boca da trena, que é a leitura |
| Risco de lápis e seta | O custo comprometido |
| Hachura | O trecho em que o custo passou na frente do serviço. Neutra até 10 pontos, vermelha acima disso (RN-26) |
| Linha de giz | O que falta até 100 |

Em um segundo se vê se o dinheiro anda mais rápido que a obra. É onde a interface gasta sua ousadia; todo o resto permanece quieto.

Regras da Régua:

- Aparece no painel, na obra e na etapa, sempre com o mesmo significado. Não é decoração nem divisória. A única exceção é a marca: o nome ObraFlux se apoia num pedaço de trena, e o [ícone](telas/prototipos/icone.svg) repete a ideia.
- Sempre acompanhada dos números em texto. O desenho fica escondido dos leitores de tela, que recebem os números e a frase.
- O número é impresso logo antes do traço dele, como na trena de verdade, e só aparece quando a boca passa desse traço: ela nunca corta um número ao meio. Sobre a fita, o risco do custo ocupa só a parte dos traços, pelo mesmo motivo.
- A escala vai até 100 e reserva um trecho até 120 para o custo que estourou. Acima disso, dois traços marcam o corte, e o número continua exato.
- **Obra inteira:** grande, na moldura, com cada leitura presa à sua ponta. Não fica vermelha: o alerta é de uma etapa, e o aviso diz qual.
- **Etapas:** todas na mesma escala, uma embaixo da outra. Sem custo, não há risco: a frase diz.
- No celular, os traços vão de 5 em 5; os números continuam de 10 em 10.
- **Lista de obras:** o desenho e os dois números ("Feito 21%", "Custo 31% do previsto"); o motivo do alerta vem embaixo, com o nome da etapa.
- **Para informar o progresso:** a própria trena é o campo, e puxá-la muda o valor. Só progresso, na escala de 0 a 100, sem o trecho reservado. É a única Régua que o papel de campo vê.
- **Ela se move.** Abrir a tela puxa a trena uma vez, e a da lista cresce até a da obra ([MOTION_GUIDELINES](MOTION_GUIDELINES.md), seção 0).

## 2. O que evitar

Fundo creme com serifa e terracota; preto com neon; gradiente; coleção de cartões iguais, um por assunto; rótulos em maiúsculas sobre cada título; o mesmo número em rosca, barra e Régua; seta depois de "Ver mais"; etiqueta colorida em tudo; faixa colorida de alerta; amarelo fora da Régua; capacete, guindaste, planta azul e fita zebrada; números grandes sem contexto; emojis como ícone.

## 3. Cores

Cada cor tem uma função só.

| Nome | Hex | Uso |
|---|---|---|
| Azul | `#1F35B5` | Moldura (barra de cima, lateral, cabeçalho da obra), ação principal, links e o que entra |
| Trena | `#FFC72C` | **Só** o serviço medido, na Régua, e a marca |
| Tinta | `#161C33` | Texto e risco do custo |
| Tinta suave | `#545C74` | Texto de apoio |
| Branco | `#FFFFFF` | Folha |
| Cimento | `#F0F2F6` | Faixa das contas |
| Linha | `#DDE1EA` | Divisórias |
| Contorno | `#78819A` | Borda de campo e botão |
| Verde | `#0A7549` | Pago e recebido |
| Vermelho | `#C62D1A` | Erro, atenção, vencido, estouro e ação destrutiva |

O laranja saiu: ficava perto demais do amarelo, e o custo não precisa de cor própria, porque já tem forma própria.

| Par, sempre no pior fundo em que aparece | Contraste | Mínimo |
|---|---:|---:|
| Tinta na folha | 14,28 | 4,5 |
| Tinta suave na folha | 5,64 | 4,5 |
| Azul como texto na folha | 7,98 | 4,5 |
| Vermelho como texto | 4,94 | 4,5 |
| Verde como texto | 5,36 | 4,5 |
| Branco no botão azul | 9,40 | 4,5 |
| Branco no botão vermelho | 5,54 | 4,5 |
| Texto desabilitado sobre o fundo dele | 4,94 | 4,5 |
| Branco na moldura | 6,70 | 4,5 |
| Texto de apoio na moldura | 6,45 | 4,5 |
| Número impresso na trena | 10,78 | 4,5 |
| Trena contra a moldura | 6,02 | 3,0 |
| Borda da trena contra a folha | 3,08 | 3,0 |
| Gancho e linha de giz na folha | 3,03 | 3,0 |
| Hachura vermelha | 4,77 | 3,0 |
| Borda de campo e botão | 3,47 | 3,0 |

Calculados em 29/12/2026 a partir de [tokens.css](telas/prototipos/tokens.css). O amarelo sobre o branco tem só 1,56, por isso a fita nunca depende dele: tem borda, traços impressos e a boca preta no fim. Para quem não distingue cores, amarelo, tinta e vermelho continuam separados (ΔE de 23,7 no pior par).

Cor nunca é o único sinal: todo estado tem texto ou ícone. Lucro não fica verde, para não sugerir "tudo bem" sem contexto. No alto contraste do sistema, a Régua leva as cores e o fundo dela. Tema escuro fica fora da versão 1, mas os tokens são semânticos para permitir adicioná-lo.

## 4. Tipografia

**Archivo**, variável, licença OFL, hospedada junto do app. Uma família, duas larguras: a **estreita** (80%) e forte no que se lê de longe, como numeração de trena e placa de obra; a normal em todo o resto. A estreita também faz caber mais de um nome de obra comprido no celular. O arquivo inclui algarismos tabulares (`tnum`), **obrigatórios** em dinheiro, datas e quantidades.

| Token | Tamanho / linha | Peso | Largura | Uso |
|---|---|---|---|---|
| `display` | 44 / 48; na proposta, 64 / 64 no computador e 40 / 42 no celular | 750 | 80% | Landing e proposta |
| `title-1` | 40 / 44; no celular, 32 / 34 | 750 | 80% | Nome da obra, título de página |
| `title-2` | 24 / 28 | 700 | 80% | Seção |
| `title-3` | 17 / 24 | 650 | 100% | Nome na lista |
| `figure-1` | 34 / 38 | 750 | 80% | Resultado: lucro e margem |
| `figure-2` | 22 / 28 | 700 | 80% | Número de linha |
| `body` | 16 / 24 | 400 | 100% | Texto e campos |
| `ui` | 15 / 20 | 500 a 600 | 100% | Tabelas, menus e botões |
| `caption` | 14 / 20 | 400 | 100% | Apoio |

O texto de apoio subiu para 14 px, porque a tela é lida na obra, com sol. Abaixo disso, só os números impressos na trena (13) e os nomes da barra inferior (12). Campos usam 16 px, para evitar zoom automático no iOS. Texto corrido até 70 caracteres por linha.

## 5. Espaço, forma e profundidade

- **Espaçamento:** 4, 8, 12, 16, 24, 32, 48, 64. Proximidade agrupa antes de borda ou caixa.
- **Moldura e folha:** a moldura azul diz onde a pessoa está; a folha branca traz os dados. Uma folha por tela, com seções separadas por espaço e, no máximo, uma faixa cimento. Ela sai pela direita e por baixo, então só tem canto onde encontra a moldura.
- **Raio:** 8 em campos e botões, 15 no que flutua (8 do botão, 6 de folga e 1 de borda, para os cantos serem concêntricos), 24 na folha, 0 em linhas de tabela.
- **Profundidade:** sombra só no que flutua (menu, diálogo, aviso e ações do celular). Todo elemento com sombra leva também uma borda transparente, que aparece no alto contraste do sistema.
- **Ícones:** desenhados em 20 × 20, traço de 2, sem dependência nova. Em linha; o da página atual é cheio.
- **Contas:** na ordem em que se faz no papel: o que entra, menos o que sai, igual ao que fica. O resultado é o maior número. Cada nome com link leva aos lançamentos que formam o valor (RF-20).
- **Alvo de toque:** mínimo de 44 × 44 px.

## 6. Layout

| Largura | Navegação | Conteúdo |
|---|---|---|
| Até 767 px | Barra inferior com 4 destinos e "Mais"; seções da obra em um menu no alto | Uma coluna; ações principais flutuam ao alcance do polegar |
| 768 a 1199 px | Lateral recolhida, só com ícones | Uma ou duas colunas |
| A partir de 1200 px | Lateral aberta, com ícone e nome | Lista e detalhe quando ajudar a comparar |

A barra de cima leva os destinos principais e a conta; a lateral leva as seções da obra aberta. No celular, a mesma lista vira o menu "Seções da obra".

**Obra:** na moldura, o nome, o cliente, a situação, o aviso que leva à etapa com problema e a trena da obra inteira, com o início embaixo do zero e a entrega embaixo do 100. Na folha, as etapas, as contas, os lançamentos em ordem de data, com uma linha marcando hoje, e as diárias.

No celular, tabela vira lista estruturada, não rolagem horizontal. O editor de orçamento é a exceção mais difícil: no celular edita um item por vez, e precisa ser validado antes de codificar.

**Painel:** abre com as obras que pedem atenção, em ordem, com os motivos (custo à frente do progresso, prazo vencido), e não com quatro cartões de números. Cada linha é uma obra com sua Régua, seguida de vencidos e caixa.

**Página pública da proposta:** é a vitrine da empresa cliente, não do ObraFlux. O nome dela vem em primeiro plano, e a nossa marca fica discreta no rodapé. Não tem Régua, que só mede obra. Um traço abre o documento e outro, no fim, recebe o nome de quem aceita.

**Editor de orçamento:** o que se digita tem uma linha embaixo, como no talão de papel; o que a tela calcula não tem.

**Papel de campo:** abre direto em "Hoje", com a obra atribuída, a equipe e o progresso.

## 7. Padrões e componentes

As telas-chave têm desenho próprio. Todas as outras usam um destes padrões:

| Padrão | Estrutura | Exemplos |
|---|---|---|
| Lista | Título, ação principal, filtros, linhas, paginação | Clientes, lançamentos, profissionais |
| Formulário | Uma coluna, grupos por assunto, ação fixa no celular | Cliente, obra, lançamento |
| Detalhe | Resumo no topo, seções, ações do estado atual | Obra, orçamento enviado |
| Diálogo | Uma decisão, verbo no botão, consequência descrita | Cancelar, gerar parcelas, fechar diárias |

Se uma tela não couber em nenhum, ela vira tela-chave e precisa de desenho.

Componentes da versão 1:

Botão, campo, seletor, data, dinheiro, quantidade, caixa de seleção, escolha entre poucas opções, contador, diálogo, painel lateral, menu, aviso, aviso que passa, abas, tabela/lista, paginação, situação (ícone e palavra, sem etiqueta colorida), estado vazio, esqueleto, Régua, Régua que se puxa, divisa do preço e resumo de valores.

Detalhes em [componentes.md](telas/componentes.md), [navegacao.md](telas/navegacao.md), [textos.md](telas/textos.md) e nos quatro `padrao-*.md`. Cada um documenta: padrão, sobre, foco, pressionado, desabilitado, carregando e erro. Foco visível com 2 px e afastamento de 2 px, azul na folha e branco na moldura. Comportamento e acessibilidade vêm do Base UI; aparência é nossa. Na Fase 2 bastaram os elementos do próprio navegador (`<dialog>` e `popover`), sem Base UI nem classes do Tailwind; a decisão de manter ou tirar os dois da stack aguarda o usuário.

## 8. Texto

- Verbo que diz o que acontece: "Enviar orçamento", não "Confirmar". O aviso repete: "Orçamento enviado".
- Erro diz o que houve e como resolver. Sem pedir desculpas.
- Vazio convida à ação: "Nenhuma obra ainda. Aprove um orçamento ou cadastre uma obra em andamento."
- Moeda `R$ 1.250,90`, com espaço que não quebra depois do cifrão; data `29/12/2026`. Frases em caixa normal.
