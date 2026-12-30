# Produto

**ObraFlux** ajuda pequenas empresas de obra e reforma a saber se cada obra está dando dinheiro **antes** que ela termine.

> Itens marcados com **[hipótese]** não vieram dos requisitos recebidos. São propostas a validar com clientes reais.

## 1. Problema

O orçamento nasce numa planilha, a aprovação acontece no WhatsApp, a despesa fica no bolso e a diária num caderno. Cada pedaço funciona sozinho, mas ninguém consegue responder no meio da obra: "do que eu cobrei, quanto já foi e quanto sobra?". A resposta chega no fim, quando não há mais o que corrigir. **[hipótese]**

## 2. Público

| Perfil | Quem é | O que precisa | Prioridade |
|---|---|---|---|
| **Dono de empresa de reforma** | 2 a 10 obras simultâneas, 1 a 5 pessoas no escritório **[hipótese]** | Orçar rápido, receber o aceite, enxergar margem e caixa | Principal |
| Gestor de obra | Engenheiro, arquiteto ou mestre que coordena | Etapas, progresso, custos da obra | Secundário |
| Encarregado | Está no canteiro, com celular e internet ruim | Registrar diária e progresso em segundos | Secundário |
| Cliente final | Contratou a reforma | Entender e aceitar a proposta sem criar conta | Indireto |

**Fora do público na versão 1:** incorporadoras, obras públicas e construtoras que exigem SINAPI, medição contratual ou ERP fiscal. Já existem produtos fortes nesse espaço, e atendê-las mudaria o produto inteiro.

## 3. Proposta de valor

**Um dado digitado no orçamento acompanha a obra até o resultado.** As etapas orçadas viram etapas da obra. O custo previsto vira a referência das despesas. A diária registrada em campo vira conta a pagar.

O diferencial não é ter mais módulos. É essa ligação funcionar sem redigitação.

## 4. Versões

A divisão é uma **proposta** e não retira nada do que você pediu; só define a ordem.

**Versão 1, o núcleo.** É o que os pilotos usam primeiro:

```text
Cliente → Orçamento → Aceite → Obra → Diárias e despesas → Margem e caixa
```

| Na versão 1 | Por que não pode faltar |
|---|---|
| Conta, empresa, convites e 4 papéis | Multi-tenancy e acesso são a base de tudo |
| Clientes | Destinatário do orçamento |
| Orçamentos com etapas, itens, markup ou margem e revisões | Entrada do ciclo |
| Link público com aceite, envio por e-mail e PDF pelo navegador | Encurta a venda e registra a decisão |
| Obras com etapas, prazos, progresso, alterações pedidas, aditivos e supressões | Reforma sem aditivo praticamente não existe **[hipótese]** |
| Contas a pagar e a receber, parcelas e fluxo de caixa | Metade da conta da margem |
| Profissionais, atribuição, diárias e fechamento | Mão de obra costuma ficar fora do controle **[hipótese]** |
| Resultado por obra e painel | É a resposta que o cliente está comprando |
| Exportação CSV | O cliente precisa poder levar os dados embora |

**Versão 2.** Fotos de progresso, atividades, produtividade e histórico, relatórios financeiros e portal do cliente.

| Depois das duas versões | Gatilho para entrar |
|---|---|
| Anexo de comprovantes | Primeiro pedido recorrente dos pilotos (candidato nº 1) |
| Introdução guiada ao produto | Pilotos travarem no primeiro uso |
| Catálogo de insumos e modelos de orçamento | Duplicar orçamento deixar de bastar |
| Uso sem internet | Pilotos perderem registro em campo |
| Cobrança da assinatura | Antes do primeiro cliente pagante |
| Cronograma Gantt, compras e estoque | Demanda comprovada |
| Mais de uma conta de caixa, SINAPI, NFS-e, conciliação bancária, app nativo | Mudança de público ou receita que justifique |

## 5. Jornadas principais

1. **Do orçamento ao aceite.** O dono cria o orçamento, vê custo, preço e margem lado a lado, envia o link pelo WhatsApp. O cliente abre no celular, lê e aceita informando o nome.
2. **Do aceite à obra.** O dono toca em "Iniciar obra". Etapas e custos previstos já estão lá.
3. **Um dia de obra.** O encarregado abre o celular, marca quem trabalhou e atualiza o progresso. Não vê valores.
4. **Fechamento da semana.** O gestor revisa as diárias, fecha o período e as contas a pagar são criadas.
5. **Decisão.** O dono abre o painel, vê que uma etapa consumiu mais custo do que avançou e age.
6. **Aditivo.** O cliente pede algo a mais. O gestor cria um aditivo, envia o link e, no aceite, contrato e etapas da obra são atualizados.
7. **Portal (versão 2).** O cliente abre o link da obra, confirma o código recebido por e-mail e vê andamento, fotos liberadas e pagamentos.

## 6. Como saber se funcionou

Metas de piloto **[hipótese]**, com 3 a 5 empresas reais:

- 3 empresas completam o ciclo, do orçamento à margem, em uma obra real.
- Na quarta semana, ao menos metade ainda lança despesas ou diárias.
- O dono responde qual obra tem a pior margem em menos de 10 segundos.
- Pelo menos 2 aceitam pagar.

## 7. Mercado

Há concorrência direta. Um [guia de 2026](https://hackceleration.com/pt/labs/melhor/erp-para-pequenas-construtoras) cita o Mais Controle a partir de R$ 269/mês no plano anual, e o Sienge oferece o [Gestor Obras](https://sienge.com.br/gestor-obras/) para pequenas empresas. São fontes secundárias, sem confirmação direta com os fornecedores.

**Consequência:** "gestão de obras" não é diferencial. O ObraFlux precisa ganhar em rapidez para orçar, uso em campo e clareza da margem.

## 8. Glossário

O código usa inglês e a interface usa português. Esta tabela é o único dicionário.

| Interface | Código | Significado |
|---|---|---|
| Empresa | `organization` | Tenant |
| Participação | `membership` | Vínculo de uma pessoa com uma empresa |
| Orçamento / Revisão | `budget` / `revision` | Proposta / versão dela |
| Aditivo | `budget.is_addendum` | Orçamento que altera uma obra existente |
| Supressão | `budget.is_deduction` | Aditivo que reduz escopo e valor |
| Obra | `project` | Execução contratada |
| Etapa | `stage` | Divisão do orçamento ou da obra |
| Lançamento | `finance_entry` | Conta a pagar ou a receber |
| Profissional | `worker` | Quem executa; não precisa ter login |
| Diária | `work_log` | Dia trabalhado |
| Fechamento | `payroll closing` | Transforma diárias em contas a pagar |
| BDI/markup | `markup_percent` | Acréscimo sobre o custo |
| Margem | `margin` | Lucro sobre o preço |
