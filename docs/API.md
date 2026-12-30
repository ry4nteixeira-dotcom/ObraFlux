# API

Base `/api/v1`, JSON, sessão por cookie. O OpenAPI gerado pelo FastAPI é o contrato exato; este documento fixa convenções e superfície.

## Convenções

- **Dinheiro e quantidade são texto decimal** (`"1250.90"`). Número JSON vira ponto flutuante no navegador.
- Datas `AAAA-MM-DD`; instantes em UTC ISO 8601.
- A empresa **nunca** vem na URL nem no corpo. Sai da sessão.
- Recurso de outra empresa responde `404`, igual a um inexistente. Falta de permissão no próprio tenant responde `403`.
- Listas: `?page=1&page_size=50` (máximo 100), resposta `{items, total, page, page_size}`.
- Criações aceitam `id` UUID gerado pelo cliente. Repetir o mesmo envio devolve `409 already_exists` e não duplica.
- Ações de negócio são subrecursos `POST` com verbo, porque não são simples edição de campo.
- Campos desconhecidos no corpo são rejeitados.
- Todo texto, lista, valor e data tem limite; corpo JSON até 1 MB.
- Respostas de `field` usam esquemas próprios, sem campos de dinheiro. Não são campos ocultos pela interface.

## Erros

```json
{
  "type": "about:blank",
  "title": "Orçamento já enviado",
  "status": 409,
  "code": "budget_not_editable",
  "detail": "Crie uma revisão para alterar este orçamento.",
  "request_id": "0f9c...",
  "errors": [{"field": "stages.0.items.2.quantity", "code": "must_be_positive"}]
}
```

| Status | Uso |
|---|---|
| 401 | Sem sessão válida |
| 403 | Sem permissão ou origem inválida |
| 404 | Inexistente ou de outra empresa |
| 409 | Situação não permite, versão desatualizada, duplicidade ou registro ocupado (`busy`) |
| 413 | Corpo acima do limite |
| 422 | Dados inválidos |
| 429 | Muitas tentativas ou cota de e-mail, com `Retry-After` |
| 500 | Erro inesperado: só o `request_id` |
| 503 | Banco indisponível ou consulta interrompida pelo tempo máximo |

## Superfície

Inclui as rotas da versão 2 (fotos, atividades, relatórios e portal).

| Método e rota | Requisito |
|---|---|
| `POST /auth/signup` · `/auth/login` · `/auth/logout` | RF-01, RF-02 |
| `POST /auth/verify-email` · `/auth/resend-verification` · `/auth/forgot-password` · `/auth/reset-password` | RF-01, RF-02 |
| `GET /me` · `POST /me/active-organization` | RF-04 |
| `GET /me/two-factor` · `POST /me/two-factor/setup` · `/enable` · `/disable` (`/auth/login` aceita `code`) | SEC-28 |
| `GET PATCH /organization` · `POST /organization/transfer-ownership` | RF-01 |
| `GET /members` · `PATCH /members/{id}` | RF-03 |
| `GET POST /invitations` · `POST /invitations/{id}/revoke` | RF-03 |
| `POST /public/invitations` (o token vai no corpo) · `POST /invitations/accept` | RF-03 |
| `GET POST /clients` · `GET PATCH /clients/{id}` · `POST /clients/{id}/archive` · `/unarchive` | RF-05 |
| `GET POST /budgets` · `GET PUT DELETE /budgets/{id}` | RF-06 |
| `POST /budgets/{id}/duplicate` · `/revise` · `/send` | RF-07, RF-08, RF-09 |
| `GET /budgets/{id}/share-link` | RF-09 |
| `POST /budgets/{id}/decision` | RF-10 |
| `POST /budgets/{id}/start-project` | RF-11 |
| `GET POST /projects` · `GET PATCH /projects/{id}` · `POST /projects/{id}/status` | RF-12, RF-13 |
| `PUT /projects/{id}/stages` · `PATCH /projects/{id}/stages/{stage_id}/progress` | RF-13 |
| `GET PUT /projects/{id}/members` | RF-39 |
| `POST /projects/{id}/addenda` | RF-14, RF-38 |
| `POST /budgets/{id}/notify-decision` | RF-37 |
| `GET /projects/{id}/result` | RF-20 |
| `GET POST /finance/entries` · `GET PATCH /finance/entries/{id}` | RF-15 |
| `POST /finance/entries/{id}/pay` · `/unpay` · `/cancel` · `/split` | RF-16 |
| `GET POST /workers` · `GET PATCH /workers/{id}` · `POST /workers/{id}/archive` · `/unarchive` | RF-17 |
| `GET /work-logs` · `GET /work-logs/day` · `POST /work-logs/batch` | RF-18 |
| `POST /work-logs/closing/preview` · `POST /work-logs/closing` | RF-19 |
| `GET /dashboard` | RF-21 |
| `GET /exports/finance.csv` · `/exports/work-logs.csv` | RF-22 |
| `POST /public/budgets` · `POST /public/budgets/decision` (o token vai no corpo) | RF-09, RF-10 |
| `POST /budgets/{id}/send-email` | RF-24 |
| `GET POST /projects/{id}/photos` · `PATCH DELETE /photos/{id}` | RF-25 |
| `GET POST /projects/{id}/change-requests` · `PATCH /change-requests/{id}` | RF-26 |
| `GET /finance/cash-flow` | RF-27 |
| `GET /reports/{name}` · `GET /reports/{name}.csv` | RF-28 |
| `GET PUT /projects/{id}/workers` | RF-29 |
| `GET /productivity` · `GET /work-history` | RF-31, RF-32 |
| `POST /projects/{id}/portal-link` · `/portal-link/revoke` | RF-33 |
| `POST /portal/{token}/code` · `/portal/{token}/session` | RF-33 |
| `GET /portal/{token}` · `POST /portal/{token}/budgets/{id}/decision` | RF-34, RF-35 |
| `POST /budgets/{id}/receivables` | RF-36 |
| `GET POST /service-types` · `PATCH /service-types/{id}` | RF-30 |
| `GET POST /activities` · `PATCH DELETE /activities/{id}` | RF-30 |
| `PATCH /organization/cash-opening` | RF-27 |
| `GET /exports/clients.csv` · `/exports/budgets.csv` | RF-22 |
| `GET /health` | Operação |
| `GET /diag` | Medição; desligada (`404`) salvo durante uma medição |

O aviso do RF-37 é enviado após o commit da decisão; a rota `notify-decision` só reenvia o que falhou.

## Contratos que merecem atenção

**Margem desejada (RF-23)** é convertida em `markup_percent` na tela; o contrato de `PUT /budgets/{id}` não muda.

**Convite (RF-03)** aceita três casos: sem conta, envia `token`, `name` e `password` e nasce usuário e participação, sem empresa nova; conta logada com o mesmo e-mail envia só o `token`; conta existente sem sessão recebe `409 login_required`. O token no caminho é mascarado nos logs.

**Atividades (RF-30)** são um recurso próprio, com os IDs das diárias participantes. A unidade vem do serviço.

**`GET /portal/{token}`** exige a sessão do portal e tem esquema próprio, sem nenhum campo de custo.

**`PUT /budgets/{id}`** substitui o rascunho inteiro (etapas e itens) numa transação. É mais simples e seguro que dezenas de rotas por item. Envia `lock_version`; versão antiga recebe `409 stale_version`. Totais enviados são rejeitados, pois só o servidor os calcula. O rascunho pode ser salvo incompleto; o que falta para enviar volta de uma vez, em `422 budget_incomplete`.

**`GET /budgets`** traz uma linha por número, a da última revisão. `status` aceita `draft`, `sent`, `expired`, `approved` e `rejected`; `expired` é o enviado com a validade vencida. As revisões anteriores vêm em `revisions`, ao abrir o orçamento.

**`POST /budgets/{id}/start-project`** pode ser repetida: a segunda vez devolve a obra que já existe.

**`GET /projects`** e **`GET /projects/{id}`** são as mesmas para todos os papéis. O campo recebe só as obras atribuídas, em um esquema sem nenhum campo de valor; obra não atribuída responde `404`.

**`PUT /projects/{id}/stages`** troca a lista inteira, na ordem enviada, e preserva o progresso. O custo previsto que veio do orçamento não muda por aqui (`planned_from_budget`), nem a etapa sai (`stage_from_budget`): isso se faz por aditivo ou supressão. `stage_in_use` protege a etapa com lançamento, diária ou supressão (RN-14).

**Aditivo e supressão** são orçamentos (`kind`: `contract`, `addition` ou `suppression`) ligados à obra. Seguem o mesmo caminho de rascunho, envio e aceite; o aceite muda contrato e etapas na mesma transação, e dá por feito o pedido do cliente que os originou.

**`POST /finance/entries`** cria uma conta, ou de 2 a 60 parcelas mensais quando vem `installments`: o `amount` é o total, e o centavo que sobra vai para as primeiras (RN-16). `GET` aceita `direction`, `status` (`open` inclui as vencidas; `not_canceled`, tudo o que vale), `project_id`, `stage_id`, `due_from`, `due_to` e `search`, e devolve `amount_total`, a soma de tudo o que o filtro pegou.

**Conta paga** não muda valor, obra, etapa nem categoria (`409 entry_paid`), e conta que veio do fechamento de diárias também não (`409 entry_from_closing`). Obra encerrada não recebe conta nova, mas as que já estavam lá ainda se pagam e se corrigem.

**`GET /exports/*.csv`** usa ponto e vírgula, vírgula decimal e datas em dia/mês/ano, e fica registrada na auditoria.

**`GET /work-logs/day`** (`project_id`, `date`) devolve a folha do dia: quem pode ser marcado, com os atribuídos primeiro, e o que já está marcado. Não tem valor nenhum, para papel nenhum.

**`POST /work-logs/batch`** recebe só o que mudou no dia: para cada profissional e etapa, quanto **deve ficar** (`0`, `0.5`, `1` ou `1.5`; zero tira a diária). Por isso repetir o envio não duplica, e não há rotas separadas para corrigir e apagar. Recusa: mais de 1,5 na mesma obra e dia (`day_limit`), dia futuro (`future_day`) ou, para o campo, mais de 7 dias atrás (`too_old`), obra pausada (`409 project_paused`), diária fechada (`409 log_closed`) e, para o campo, diária de outra pessoa (`403 log_of_other`).

**`POST /work-logs/closing/preview`** recebe `until` e, se quiser, `project_id`. Devolve os grupos, um por profissional, obra e etapa, e um `fingerprint` do que foi mostrado. Passando de 500 diárias, traz as mais antigas e `more: true`.

**`POST /work-logs/closing`** recebe os IDs exibidos na prévia e o `fingerprint` dela. Se algum mudou ou já foi fechado, responde `409 closing_changed` e nada é gravado: a pessoa nunca fecha algo diferente do que viu.

**`POST /public/budgets`** devolve a visão do cliente. É `POST` para o token ir no corpo: no caminho, ele apareceria no log de quem hospeda. O link que o cliente recebe é `/proposta#token`, e o navegador não manda ao servidor o que vem depois do `#`.

**`POST /public/budgets/decision`** recebe `token`, `decision`, `name`, `note` e a `revision` visualizada. Só funciona para orçamento enviado e dentro da validade.

**`GET /projects/{id}/result`** devolve cada parcela da conta (contratado, previsto, comprometido, pago, diárias em aberto, sem etapa) e as margens já calculadas. O frontend não refaz a conta.
