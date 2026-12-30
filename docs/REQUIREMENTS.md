# Requisitos

Os IDs são estáveis e devem ser citados em planos, testes e revisões.
Origem: **P** = pedido recebido; **A** = proposta do arquiteto, aprovada com o plano em 29/12/2026.

## 1. Requisitos funcionais

**Entrega aprovada:**

| Versão | Requisitos | Conteúdo |
|---|---|---|
| **1 (núcleo)** | RF-01 a RF-24, RF-26, RF-27, RF-29 e RF-36 a RF-39 | Orçamento, aceite, obra, financeiro, diárias e resultado |
| **2** | RF-25, RF-28 e RF-30 a RF-35 | Fotos, relatórios, atividades, produtividade e portal |

A versão 2 continua especificada aqui e no banco. Só muda a ordem de construção.

| ID | Requisito | Critério de aceitação | Origem |
|---|---|---|---|
| RF-01 | Criar conta e empresa | O cadastro direto cria usuário, empresa e proprietário numa transação; quem entra por convite não cria empresa (RF-03). O e-mail precisa ser confirmado antes de convidar pessoas ou compartilhar orçamento | P |
| RF-02 | Entrar, sair e redefinir senha | Sair invalida a sessão no servidor; redefinir a senha encerra todas as sessões | P |
| RF-03 | Convidar pessoas e definir papel | Convite vale 7 dias, uso único, e só é aceito pelo mesmo e-mail. Sem conta, o convidado informa nome e senha e entra na empresa, sem criar outra; o convite confirma o e-mail | P |
| RF-04 | Trocar de empresa ativa | Nenhum dado da empresa anterior continua na tela ou no cache | A |
| RF-05 | Cadastrar, buscar e arquivar clientes | Arquivar preserva o histórico; cliente arquivado não aparece em novos orçamentos | P |
| RF-06 | Montar orçamento com etapas e itens | Custo, preço e margem são atualizados na tela e conferidos pelo servidor ao salvar | P |
| RF-07 | Duplicar orçamento | Gera rascunho com novo número, sem vínculo com obra | A |
| RF-08 | Revisar orçamento enviado | Nova revisão substitui a anterior, cujo link passa a informar que há versão nova | A |
| RF-09 | Compartilhar por link público | A página mostra só a visão do cliente (RN-08) e imprime em A4 sem cortes | A |
| RF-10 | Aceitar ou recusar | O cliente pelo link, ou a equipe registrando decisão recebida por outro meio; guarda nome, data e origem | A |
| RF-11 | Iniciar obra a partir de orçamento aprovado | Etapas e custos previstos são copiados; repetir a ação não duplica | P |
| RF-12 | Cadastrar obra em andamento | Aceita obra sem orçamento, com valor contratado e custos informados | A |
| RF-13 | Gerenciar etapas, prazos e progresso | Progresso segue RN-12; atraso segue RN-38 | P |
| RF-14 | Registrar aditivo de acréscimo | Ao ser aprovado, soma valor e etapas à obra na mesma transação | A |
| RF-15 | Lançar contas a pagar e a receber | Com ou sem obra; parcelamento fecha com o total exato | P |
| RF-16 | Dar baixa, estornar baixa e cancelar | Cancelamento exige motivo; tudo fica na auditoria | P |
| RF-17 | Cadastrar profissionais | Diária padrão alterada não muda registros passados | P |
| RF-18 | Registrar diárias em lote | Vários profissionais, um dia, uma obra, num envio só | P |
| RF-19 | Fechar diárias por período | Mostra prévia, cria contas a pagar e marca as diárias como fechadas | A |
| RF-20 | Ver resultado da obra | Contratado, previsto, comprometido, pago, recebido, margem projetada e lucro realizado (RN-33), com acesso aos lançamentos que formam cada número | P |
| RF-21 | Ver painel da empresa | Obras na ordem da RN-44, com a margem projetada visível e opção de ordenar por ela; vencidos e caixa dos próximos 30 dias conforme o papel | P |
| RF-22 | Exportar CSV | Clientes, orçamentos, lançamentos e diárias; abre corretamente em planilha em português | A |
| RF-23 | Definir o preço pela margem desejada | A margem informada vira markup (RN-28); a tela mostra os dois | P |
| RF-24 | Enviar a proposta por e-mail | Envia o link ao e-mail do cliente e registra quando foi o último envio; reenviar e copiar o link continuam disponíveis | P |
| RF-25 | Anexar fotos de progresso | Várias por vez, pelo celular, com obra, etapa e legenda (RN-29, RN-30) | P |
| RF-26 | Registrar alterações pedidas pelo cliente | Descrição, data e situação; pode virar aditivo (RN-31) | P |
| RF-27 | Ver fluxo de caixa | Realizado e previsto por período, com saldo acumulado e saldo previsto (RN-32, RN-37, RN-42) | P |
| RF-28 | Emitir relatórios financeiros | Resultado por obra, despesas por categoria e contas vencidas, com CSV e impressão | P |
| RF-29 | Atribuir trabalhadores às obras | Com função e período; aparecem primeiro no registro do dia (RN-35) | P |
| RF-30 | Registrar atividades | Várias por dia: o que foi feito, quem participou e, se houver, serviço e quantidade (RN-39) | P |
| RF-31 | Acompanhar produtividade | Por serviço, obra e equipe participante (RN-34) | P |
| RF-32 | Consultar histórico de serviços | Por profissional e por obra, com filtro de período | P |
| RF-33 | Acessar o portal do cliente | Link da obra mais código enviado por e-mail; a empresa revoga quando quiser (SEC-18) | P |
| RF-34 | Consultar orçamentos e aprovar propostas no portal | Contrato e aditivos na visão do cliente; decidir segue RF-10. Antes de existir obra, o cliente usa o link da proposta (RF-09) | P |
| RF-35 | Acompanhar obra no portal | Progresso por etapa, fotos liberadas e pagamentos (RN-36) | P |
| RF-36 | Gerar as parcelas a receber do orçamento aprovado | Informando número de parcelas e primeiro vencimento; uma única vez por orçamento (RN-40) | A |
| RF-37 | Avisar a empresa da decisão do cliente | E-mail a quem enviou a proposta (ou ao proprietário, se essa pessoa saiu ou passou para o campo) quando ela é aceita ou recusada pelo link ou pelo portal; se o envio falhar, a tela mostra e permite reenviar | A |
| RF-38 | Reduzir o escopo por aditivo de supressão | Indica itens e etapa da obra; aprovado pelo cliente, reduz contrato e custo previsto na mesma transação (RN-45) | A |
| RF-39 | Dar ao usuário de campo acesso por obra | Só as obras atribuídas aparecem; retirar o acesso vale na requisição seguinte | A |

## 2. Regras de negócio

### Orçamento

- **RN-01** Custo da linha = `arredonda(quantidade × custo unitário, 2)`. Preço da linha = `arredonda(custo da linha × (1 + markup/100), 2)`. Arredondamento: metade para longe do zero.
- **RN-02** Total = soma dos preços das linhas − desconto. O desconto não pode superar a soma.
- **RN-03** Markup e margem são diferentes e aparecem os dois. Markup de 30% equivale a margem de 23,08%.
- **RN-04** Situações permitidas:

  ```mermaid
  stateDiagram-v2
    [*] --> draft
    draft --> sent: enviar
    sent --> approved: aceitar
    sent --> rejected: recusar
    sent --> superseded: criar revisão
    rejected --> superseded: criar revisão
    approved --> [*]
    superseded --> [*]
  ```

- **RN-05** Só rascunho é editável. Enviar exige ao menos um item, total acima de zero e validade igual ou posterior a hoje.
- **RN-06** Orçamento expirado é o enviado com validade vencida. Não aceita decisão pelo link; exige nova revisão.
- **RN-07** Só pode ser excluído rascunho da primeira revisão. Os demais são histórico.
- **RN-08** O link público mostra descrição, quantidade, unidade e preço. **Nunca** mostra custo, markup, margem ou observação interna.
- **RN-09** O aceite registra concordância, nome e data. Não é apresentado como assinatura digital certificada.

### Obra

- **RN-10** Valor contratado = valor-base + orçamentos aprovados ligados à obra − supressões aprovadas (RN-45).
- **RN-11** Um orçamento aprovado inicia no máximo uma obra. Obra concluída ou cancelada não recebe aditivo, diária nem novo custo, e um aditivo já enviado **não pode ser aceito** (pelo link ou internamente) enquanto ela estiver assim; concluída pode ser reaberta por administrador ou proprietário.
- **RN-12** Progresso da obra = média do progresso das etapas ponderada pelo custo previsto. Se o custo previsto total for zero, média simples.
- **RN-13** Concluir **ou cancelar** a obra com diárias não fechadas é bloqueado: primeiro se fecha ou se exclui. Com contas em aberto, apenas avisa. Se um fechamento for cancelado depois, um novo fechamento é permitido mesmo com a obra encerrada.
- **RN-14** Etapa com lançamento, diária ou supressão não pode ser excluída.

### Financeiro

- **RN-15** Lançamento é quitado por inteiro. Pagamento parcial é feito dividindo o lançamento em dois. Lançamento criado por fechamento de diárias não pode ser dividido nem ter o valor alterado, porque representa diárias específicas. Dividir duas vezes pelo mesmo envio divide uma vez só. As partes mantêm obra, etapa, categoria e, se for parcela, o mesmo grupo e número.
- **RN-16** Parcelas: o centavo restante vai para as primeiras. R$ 100,00 em 3 vira 33,34 + 33,33 + 33,33.
- **RN-17** Vencido = em aberto com vencimento anterior a hoje, no fuso da empresa.
- **RN-18** Lançamento pago não muda valor, obra ou categoria. É preciso estornar a baixa antes.
- **RN-19** Lançamento nunca é apagado, só cancelado com motivo.

### Equipe

- **RN-20** A diária aceita meia, inteira ou uma e meia. O valor do dia é copiado no registro. O mesmo profissional pode ter um registro por etapa no mesmo dia e obra, somando no máximo 1,5; o valor de cada registro é arredondado isoladamente.
- **RN-21** O fechamento gera um lançamento por profissional, obra e etapa. Diária fechada é imutável; cancelar o lançamento devolve as diárias à condição de abertas.
- **RN-22** ObraFlux registra diárias de prestadores. Não calcula folha, encargos nem vínculo CLT, e a interface não deve sugerir isso.

### Resultado

- **RN-23** Comprometido = contas a pagar não canceladas da obra + diárias ainda não fechadas. Diária fechada já é conta a pagar, portanto não soma duas vezes.
- **RN-24** Margem prevista = (contratado − custo previsto) ÷ contratado.
- **RN-25** Margem projetada = (contratado − maior valor entre previsto e comprometido) ÷ contratado. Com contratado zero, exibe "sem valor contratado".
- **RN-26** Uma etapa pede atenção quando (a) comprometido supera o previsto ou (b) o percentual do previsto já comprometido passa o progresso em mais de 10 pontos. O limite de 10 é inicial e deve ser calibrado nos pilotos. A condição (b) só vale para etapa com custo previsto acima de zero. Comprar material antes de executar também dispara o aviso: conferir nas entrevistas se isso ajuda ou incomoda.
- **RN-27** Custo sem etapa aparece em linha própria, para nunca sumir do total.

**Limite conhecido:** a margem projetada só piora quando o custo total previsto é ultrapassado. O aviso antecipado vem da RN-26, que depende de progresso informado com honestidade. A interface deve mostrar quando o progresso foi atualizado pela última vez.

### Funcionalidades adicionais

- **RN-28** Markup = margem ÷ (100 − margem) × 100, com duas casas. Margem aceita de 0 a 90,90%. Com desconto ou arredondamento, a tela mostra a margem efetiva.
- **RN-29** Foto em JPEG, PNG ou WebP, reduzida a no máximo 1600 px no maior lado, com até 2 MB e sem metadados (inclusive localização). Limite inicial de 200 por obra.
- **RN-30** Toda foto nasce interna. Só aparece no portal depois que alguém a libera.
- **RN-31** Alteração pedida não muda o contrato. Só um aditivo aprovado muda (RN-10).
- **RN-32** No fluxo de caixa, o realizado usa a data da baixa e o previsto usa o vencimento das contas em aberto. Canceladas ficam fora; vencidas aparecem separadas.
- **RN-33** Lucro realizado da obra = recebido − pago. É diferente da margem projetada (RN-25) e não inclui diárias ainda não fechadas.
- **RN-34** Produtividade = quantidade executada ÷ diárias gastas, **por serviço** (nome e unidade). A soma das diárias da pessoa naquela obra e data é dividida igualmente entre as atividades de que participou. A quantidade é da equipe: por profissional, mostra-se a produtividade das atividades em que participou. Serviços diferentes nunca se somam, mesmo com a mesma unidade.
- **RN-35** A atribuição organiza o registro, mas não impede lançar diária de quem não foi atribuído.
- **RN-36** O portal mostra progresso, orçamentos enviados e aprovados (RN-08), fotos liberadas e contas a receber da obra. Nunca mostra custo, margem, contas a pagar ou equipe.

### Caixa, prazos e registros

- **RN-37** Saldo acumulado = saldo inicial informado pela empresa + recebidos − pagos a partir da data desse saldo. Sem saldo inicial, a tela mostra o movimento do período e pede o saldo. A versão 1 trata a empresa como um caixa único. O saldo acumulado só existe até hoje.
- **RN-38** Obra atrasada = prazo anterior a hoje e situação diferente de concluída ou cancelada. Etapa atrasada = prazo anterior a hoje e progresso abaixo de 100%. "Hoje" no fuso da empresa.
- **RN-39** Uma diária pode ter várias atividades no dia. Participam de uma atividade apenas pessoas com diária na mesma obra e data. Atividade não altera valor, por isso pode ser corrigida depois do fechamento.
- **RN-40** As parcelas geradas do orçamento seguem RN-16, com vencimentos mensais, e podem ser ajustadas enquanto em aberto. Aditivo de acréscimo aprovado gera as próprias parcelas; supressão não gera. Se **todas** as parcelas de um orçamento forem canceladas, ele pode gerar de novo.
- **RN-41** O mesmo profissional com mais de 1,5 diária no mesmo dia, somando obras, gera aviso, sem bloquear. Numa mesma obra, o limite de 1,5 bloqueia (RN-20).
- **RN-42** Saldo previsto ao fim de um período = saldo acumulado de hoje + a receber em aberto − a pagar em aberto, com vencimento até o fim do período. Contas a pagar vencidas **entram**; a receber vencidas e a receber de obra cancelada **ficam fora** e aparecem à parte. Diárias ainda não fechadas não têm vencimento: aparecem como valor à parte. Sem saldo inicial não há saldo previsto.

### Situação da obra, painel e supressão

- **RN-43** Situações da obra:

  | De | Para |
  |---|---|
  | planejada | ativa, cancelada |
  | ativa | pausada, concluída, cancelada |
  | pausada | ativa, concluída, cancelada |
  | concluída | ativa (só administrador ou proprietário) |
  | cancelada | nenhuma |

  Obra planejada ou ativa aceita diária; pausada não. Contas e aditivos são aceitos em planejada, ativa e pausada.
- **RN-44** O painel lista primeiro as obras com atenção (RN-26) ou atraso (RN-38), depois as demais; em cada grupo, da menor para a maior margem projetada, e sem valor contratado por último. Obras concluídas e canceladas não aparecem. O gestor vê vencidas apenas as contas a pagar de obra e não vê o caixa; o campo não tem painel.
- **RN-45** Supressão é um aditivo que reduz. Cada etapa dela aponta uma etapa da obra. Aprovada, subtrai o total (itens menos desconto) do contratado e o custo do previsto de cada etapa indicada; nenhum dos dois pode ficar negativo, senão a aprovação é recusada. Não cria etapa nem parcela. A visão do cliente diz que é supressão e mostra o valor a abater. As parcelas em aberto são ajustadas à mão, e a tela da obra mostra a diferença entre o contratado e as contas a receber de contrato (só administrador e proprietário).

## 3. Permissões

| Ação | Proprietário | Administrador | Gestor | Campo |
|---|:-:|:-:|:-:|:-:|
| Transferir propriedade | ✓ | | | |
| Dados da empresa, pessoas e papéis | ✓ | ✓ | | |
| Clientes e orçamentos | ✓ | ✓ | ✓ | |
| Obras, etapas, aditivos e supressões | ✓ | ✓ | ✓ | |
| Dar acesso de campo por obra | ✓ | ✓ | ✓ | |
| Painel | ✓ | ✓ | Sem caixa | |
| Resultado e custos por obra | ✓ | ✓ | ✓ | |
| Contas a pagar de obra: criar e editar | ✓ | ✓ | ✓ | |
| Dar baixa, contas a receber, despesas da empresa e caixa | ✓ | ✓ | | |
| Cancelar lançamento | ✓ | ✓ | | |
| Profissionais e fechamento | ✓ | ✓ | ✓ | |
| Progresso e diárias | ✓ | ✓ | ✓ | Só nas obras atribuídas |
| Enviar fotos e registrar atividades | ✓ | ✓ | ✓ | Só nas obras atribuídas |
| Liberar foto ao cliente, alterações pedidas, atribuir equipe | ✓ | ✓ | ✓ | |
| Gerar e revogar acesso ao portal | ✓ | ✓ | | |
| Trocar o e-mail de cliente com portal ativo | ✓ | ✓ | | |
| Gerar parcelas a receber do orçamento | ✓ | ✓ | | |
| Saldo inicial do caixa | ✓ | ✓ | | |
| Fluxo de caixa e relatórios financeiros | ✓ | ✓ | | |
| Ver qualquer valor em dinheiro | ✓ | ✓ | Só de obras e orçamentos | **Nunca** |
| Exportar | ✓ | ✓ | | |

O gestor vê o resultado da obra sem o valor recebido e sem o lucro realizado, que vêm de contas a receber. Administrador não altera nem remove o proprietário. Campo corrige diárias que criou enquanto não fechadas.

## 4. Requisitos não funcionais

| ID | Requisito | Como verificar |
|---|---|---|
| RNF-01 | Nenhum dado cruza empresas | Teste de isolamento por endpoint e por tabela |
| RNF-02 | API com p95 abaixo de 400 ms, medido no servidor já aquecido, com 10 requisições simultâneas, 200 obras e 20 mil lançamentos por empresa; exceções na RNF-13 | Teste de carga antes do piloto |
| RNF-03 | LCP abaixo de 2,5 s e INP abaixo de 200 ms em celular intermediário, já aquecido | Lighthouse e teste em aparelho real |
| RNF-04 | WCAG 2.2 AA | axe automatizado, teclado e leitor de tela nos fluxos críticos |
| RNF-05 | Uso completo a partir de 360 px, sem quebra em 320 px | Playwright em 320, 360, 768 e 1280 px |
| RNF-06 | Perda máxima de 24 h de dados e recuperação em até 4 h no piloto | Restauração ensaiada |
| RNF-07 | Duas últimas versões de Chrome, Edge, Safari e Firefox | Playwright nos três motores |
| RNF-08 | pt-BR, real e fuso por empresa; sem suporte a outros idiomas na versão 1 | Testes de formatação e virada de dia |
| RNF-09 | Desenvolvimento local sem Docker | Um computador limpo sobe o projeto seguindo o README |
| RNF-10 | Custo zero durante desenvolvimento e piloto, **exceto o domínio próprio** para envio de e-mail | Limites em ARCHITECTURE, seção 9 |
| RNF-11 | Toda entrada é conferida no servidor quanto a tipo, tamanho e faixa. Entrada inválida responde `422` apontando o campo, nunca `500`; recusa do banco vira `409` ou `422`. A tela mostra a mensagem em português junto ao campo | Teste que envia valores ruins em cada rota |
| RNF-12 | Falha não perde nem duplica trabalho: botão travado durante o envio, repetição sem duplicar, digitado preservado e tela de erro com nova tentativa e código. Banco corta consulta em 5 s e espera de trava em 3 s; e-mail desiste em 5 s; a tela desiste em 90 s, acima do tempo para o servidor acordar | Testes com falha simulada |
| RNF-13 | Metas próprias, nas condições da RNF-02: entrar, cadastrar e redefinir senha com p95 abaixo de 2 s (o cálculo de senha é lento de propósito); CSV abaixo de 5 s; fechamento de 500 diárias abaixo de 2 s | Teste de carga |
| RNF-14 | O número de consultas ao banco não cresce com a quantidade de linhas exibidas; leituras usam no máximo 10 por requisição | Teste que conta consultas com 1 e com 50 linhas |
| RNF-15 | JavaScript inicial de até 200 KB comprimido, com telas carregadas sob demanda; no máximo 2 requisições em sequência por tela; reação visual a um toque em até 100 ms; espera acima de 5 s explica que o servidor pode estar acordando | Medição no CI e no navegador |

A RNF-11 a RNF-15 atendem ao seu pedido de critérios de qualidade. Os **números são propostas (A)**, ainda não medidos, e podem ser ajustados com registro do motivo.

## 5. Estados obrigatórios de tela

Toda tela com dados define: carregando, vazia pela primeira vez, vazia por filtro, erro com nova tentativa, sem permissão e conteúdo. Todo formulário define: inválido, enviando, falha de rede **sem perder o que foi digitado** e sucesso.

Conflito de edição em orçamento (alguém salvou antes) informa o ocorrido e oferece recarregar. Nunca sobrescreve em silêncio.
