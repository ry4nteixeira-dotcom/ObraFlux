# Financeiro

**Situação: construída em 30/12/2026, na Fase 6 (T131).** Segue os padrões de lista, formulário, detalhe e diálogo. Requisitos: RF-15, RF-16, RF-22, RF-27 e RF-36; RN-15 a RN-19, RN-32, RN-37, RN-40 e RN-42.

| Tela | Endereço | Quem vê |
|---|---|---|
| Contas a pagar | `/financeiro` | Proprietário, administrador e gestor (só as de obra) |
| Contas a receber | `/financeiro/receber` | Proprietário e administrador |
| Caixa | `/financeiro/caixa` | Proprietário e administrador |
| Lançar · conta · editar | `/financeiro/nova` · `/financeiro/{id}` · `/financeiro/{id}/editar` | Como acima |
| Lançamentos da obra | `/obras/{id}/lancamentos` | O gestor vê só o que se paga |
| Gerar parcelas | No orçamento aceito que já virou obra | Proprietário e administrador |

## Regras de tela

1. A lista abre no que falta pagar, a mais antiga primeiro, com quantas são e quanto somam.
2. "Dar baixa" fica na própria linha: data e forma, e pronto. Pagamento parcial se faz em "Dividir", dentro da conta.
3. Parcelas aparecem calculadas antes de gravar ("1 de R$ 33,34 e 2 de R$ 33,33, uma por mês, a última em 31/03/2027"). Quem divide é o servidor.
4. Conta paga, ou nascida de diárias, mostra valor, obra e categoria travados, com o motivo e o que fazer.
5. Cancelar pede o motivo e diz que não tem volta. Nada é apagado.
6. Na obra, os dois lados aparecem juntos, com sinal, e uma linha "Hoje" separa o que passou do que vem.
7. "Baixar planilha" traz todos os lançamentos, pronta para abrir em português.

## Caixa

Na moldura: o saldo de hoje e a linha dele. Cheia no que já aconteceu, pontilhada no previsto, com o zero sempre no desenho. O desenho tem descrição em texto, e a tabela abaixo tem os mesmos números.

Na folha: um período por linha (entra, sai, saldo no fim). O período de hoje mostra os dois saldos, o de hoje e o previsto. Embaixo, "Fora desta conta": o que venceu e o cliente não pagou, o que é de obra cancelada e as diárias ainda não fechadas (RN-42).

| Período | O que mostra |
|---|---|
| Dos últimos 2 aos próximos 3 meses | O que abre sozinho |
| Próximas 8 semanas | Semana a semana, de segunda a domingo |
| Este ano, mês a mês · Próximos 12 meses | Doze linhas |

Sem saldo inicial: a tabela mostra só o movimento, e a moldura explica por que informar o saldo. Ele pode ser negativo.

## No celular

Cada conta vira um bloco, com o botão embaixo. Cada período do caixa vira um bloco, com o nome da coluna ao lado do número.
