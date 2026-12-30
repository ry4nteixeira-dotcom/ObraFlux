# Editor de orçamento

**Situação: composição B escolhida em 30/12/2026 (T078) e implementada (T109).** Os critérios, estados, textos e limites já valiam para as duas composições.

[Composição A](prototipos/editor-a.html) · [Composição B](prototipos/editor-b.html) · Requisitos: RF-06, RF-08 e RF-23; RN-01 a RN-07 e RN-28; RNF-11 e RNF-12.

**Pergunta da tela:** quanto custa, por quanto vendo e quanto sobra?

## As duas composições

| | A: planilha | B: dinheiro primeiro |
|---|---|---|
| Quem vem primeiro | Os itens, editados na própria linha | O preço, dividido numa barra entre custo e lucro |
| Editar um item | Na linha; no celular, num painel | Sempre num painel |
| Boa para | Digitar 40 itens só com o teclado | Negociar: puxar a divisa e ver o preço mudar |

**Por que eu tinha sugerido a A:** o objetivo da fase é orçar mais rápido que na planilha, e isso se ganha na digitação. A barra que se puxa, da B, é a melhor ideia das duas para conversar sobre preço e pode entrar na A depois.

## Critérios de aceitação

1. Custo, preço e margem mudam na hora e são conferidos pelo servidor ao salvar (RF-06). As contas seguem RN-01, RN-02 e RN-28, em centavos inteiros.
2. Margem desejada e markup aparecem juntos, e mudar um reescreve o outro (RF-23). Margem de 0 a 90,90%.
3. Com desconto ou arredondamento, a margem efetiva é mostrada.
4. Um orçamento de 40 itens é montado só com o teclado e é possível no celular.
5. Enviar exige um item, descrição e quantidade em todos, total acima de zero e validade em dia (RN-05). O que falta é listado de uma vez.
6. Só rascunho é editável. Enviado mostra os mesmos dados, travados, e "Criar revisão".
7. Falha ao salvar não perde o que foi digitado. Se alguém salvou antes, a tela avisa e não sobrescreve.

## Estrutura

Na moldura, nesta ordem: nome da obra e as ações; cliente, número, validade, "Salvo às 14:32" ou "Alterações não salvas" e "Dados da proposta"; total, custo, lucro previsto e margem efetiva; a barra que se puxa; margem desejada, markup e desconto. No celular, as ações descem para depois dos campos.

Na folha, uma etapa aberta por vez: nome, número de itens, custo e preço na linha; dentro dela, o campo com o nome da etapa, os itens em linhas ("100 un × R$ 12,00" e o preço), "Adicionar item" e, longe dele, "Excluir etapa". No fim da folha, as outras revisões, "Duplicar orçamento" e, só no primeiro rascunho, "Excluir rascunho".

O item se edita num painel: ao lado da lista, no computador, sem travá-la; de baixo para cima, no celular.

## Estados

| Estado | O que mostra |
|---|---|
| Orçamento novo | "Comece pela primeira etapa", com um exemplo de divisão e "Adicionar etapa" |
| Campo inválido | A linha fica vermelha e diz o que aceita: "Mais que zero, até 4 casas" · "Até 2 casas, como 12,50" |
| Falta algo para enviar | "Falta pouco para enviar." e a lista |
| Falha ao salvar | "Não foi possível salvar. O que você digitou continua aqui. Confira a conexão e salve de novo." |
| Alguém salvou antes | "{Nome} salvou antes de você", com "Carregar a versão nova" e "Voltar e copiar o que digitei" |
| Enviado | Dados travados e a explicação da revisão |
| Carregando, erro, sem permissão | Como no padrão |

## Interação, foco e teclado

- Puxar a divisa muda a margem e o preço, com o desconto já descontado. No teclado, ela é um campo de faixa: as setas andam de 0,1 em 0,1.
- Entrar em margem, markup ou desconto seleciona o número inteiro. Um valor recusado explica o motivo logo acima e não muda a conta.
- **Digitar sem o mouse:** Enter no nome da etapa nova abre o primeiro item; na descrição, passa para o tipo; em qualquer outro campo do item, acrescenta o próximo e volta para a descrição. Shift + Enter quebra a linha da descrição.
- No painel, "Anterior" e "Próximo" andam por todos os itens. Esc fecha, e o foco volta para a linha.
- Excluir um item ou uma etapa não pergunta: avisa e deixa desfazer por 8 segundos. Nada vai para o servidor antes de salvar.
- Um número que não se entende não é enviado: a tela diz qual é e abre o item.
- Sair com alterações não salvas pergunta antes: salvar e sair, continuar ou sair sem salvar.
- O que mudou por causa da edição acende e se apaga em 900 ms. Enquanto o dedo puxa a divisa, os números só acompanham.

## Conteúdo

Etapa com até 160 caracteres, descrição até 300, unidade até 10; 50 etapas e 500 itens; qualquer valor até R$ 999.999.999,99. Acima de cem milhões, a conta do rodapé usa letra menor.

## Composição B, a escolhida

É a descrita acima. A composição A, uma planilha editada na própria linha, fica só no [protótipo](prototipos/editor-a.html).

## Diferenças entre o protótipo e o produto

- O protótipo calcula tudo na tela. No produto a tela mostra a prévia, com os mesmos casos de teste do servidor ([calculos.json](../../specs/001-nucleo/calculos.json)), que é quem decide.
- O protótipo não tem o campo do nome da etapa, "Excluir etapa", as revisões nem o aviso ao sair: nasceram na implementação (T109).

## Não informado

- Mudar a ordem de itens e etapas não está em nenhum requisito. Decidido em 30/12/2026: a ordem é a de criação.
- Com 500 itens, a velocidade ao digitar ainda não foi medida num computador comum.
