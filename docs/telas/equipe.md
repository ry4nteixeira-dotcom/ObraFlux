# Equipe e diárias

**Situação: construída em 30/12/2026, na Fase 7 (T138).** A tela do campo está em [Hoje](hoje.md). Requisitos: RF-17 a RF-19, RF-22 e RF-29; RN-13, RN-20 a RN-22, RN-35 e RN-41.

| Tela | Endereço | Para quê |
|---|---|---|
| Profissionais | `/profissionais` · `/novo` · `/{id}` | Quem trabalha por diária, com ofício e valor do dia |
| Equipe da obra | `/obras/{id}/equipe` | Quem aparece primeiro no registro do dia, com função e período |
| Diárias da obra | `/obras/{id}/diarias` | O que foi registrado, o que falta fechar e quanto soma |
| Fechar diárias | `/diarias` | Juntar as diárias em aberto em contas a pagar |

## Regras de tela

1. Profissional não é usuário. A tela da equipe diz isso e aponta para "Acesso de campo", que é outra coisa.
2. Mudar o valor do dia avisa que só vale para as próximas diárias (RF-17).
3. O fechamento mostra uma linha por profissional, obra e etapa, com o total embaixo. O botão diz quantas diárias vai fechar.
4. Se algo mudar entre a prévia e o clique, nada é fechado: a tela avisa e mostra como está agora.
5. Passando de 500 diárias, aparecem as mais antigas, e a tela diz que as outras vêm depois.
6. Diária fechada leva à conta a pagar que nasceu dela. Corrigir é cancelar a conta e fechar de novo.
7. Encerrar a obra com diária em aberto é recusado, com o atalho para fechar. Com conta em aberto, só avisa (RN-13).
8. Nenhum texto fala em salário, folha ou funcionário (RN-22).
