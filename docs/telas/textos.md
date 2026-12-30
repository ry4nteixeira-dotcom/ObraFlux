# Textos

**Situação: proposta (T060), aguardando a sua aprovação (T067).** Vale o DESIGN_SYSTEM, seção 8: verbo que diz o que acontece, erro que diz o que houve e como resolver, sem pedir desculpas.

## Ações

| Ação | Botão | Enquanto envia | Aviso depois |
|---|---|---|---|
| Criar conta | Criar conta | Criando conta… | Conta criada. Enviamos um e-mail para confirmar. |
| Entrar | Entrar | Entrando… | — |
| Sair | Sair | Saindo… | — |
| Pedir senha nova | Enviar link | Enviando… | Se houver uma conta com este e-mail, o link chega em alguns minutos. |
| Trocar a senha | Salvar senha nova | Salvando… | Senha trocada. Entre com a nova. |
| Confirmar e-mail | Confirmar e-mail | Confirmando… | E-mail confirmado. |
| Convidar | Enviar convite | Enviando… | Convite enviado para {e-mail}. |
| Cancelar convite | Cancelar convite | Cancelando… | Convite cancelado. |
| Aceitar convite | Entrar na empresa | Entrando… | Você entrou em {empresa}. |
| Mudar papel | Salvar papel | Salvando… | Papel salvo. |
| Remover pessoa | Remover pessoa | Removendo… | {nome} não tem mais acesso. |
| Devolver acesso | Devolver acesso | Devolvendo… | {nome} voltou a ter acesso. |
| Passar a propriedade | Passar propriedade | Passando… | {nome} agora é o proprietário. |
| Salvar dados da empresa | Salvar dados | Salvando… | Dados salvos. |
| Trocar de empresa | {nome da empresa} | Trocando… | — |

Os textos das telas-chave estão na especificação de cada uma: [painel](painel.md), [proposta](proposta-publica.md), [editor](editor-orcamento.md), [obras](obras.md), [financeiro](financeiro.md), [equipe](equipe.md) e [Hoje](hoje.md).

## Papéis

| Código | Nome | Frase de apoio |
|---|---|---|
| `owner` | Proprietário | Faz tudo, inclusive passar a propriedade. |
| `admin` | Administrador | Faz tudo, menos mexer no proprietário. |
| `manager` | Gestor | Clientes, orçamentos, obras e equipe, sem o caixa. |
| `field` | Campo | Só as obras atribuídas. Nunca vê valores. |

## Erros

A tela escolhe o texto pelo `code` da API. Erro de campo aparece junto ao campo.

| `code` | Texto |
|---|---|
| `invalid_credentials` | E-mail ou senha não conferem. |
| `email_in_use` | Já existe uma conta com este e-mail. Entre ou redefina a senha. |
| `common_password` | Esta senha é muito usada. Escolha outra. |
| `invalid_token` | Este link não vale mais. Peça um novo. |
| `login_required` | Este e-mail já tem conta. Entre para aceitar o convite. |
| `email_mismatch` | O convite é de outro e-mail. Saia e entre com o e-mail convidado. |
| `email_not_verified` | Confirme seu e-mail antes de convidar pessoas ou enviar orçamentos. |
| `amount_too_large` | Nenhum valor pode passar de R$ 999.999.999,99. |
| `client_archived` | Este cliente está arquivado. Escolha outro ou desarquive este. |
| `stale_version` | Alguém salvou antes de você. Carregue a versão nova. |
| `budget_not_editable` | Este orçamento já foi enviado. Para mudar, crie uma revisão. |
| `budget_not_deletable` | Só se exclui rascunho da primeira revisão. Os demais são histórico. |
| `budget_not_revisable` | Este orçamento não aceita revisão. Abra a versão mais nova. |
| `budget_not_ready` | Só orçamento aceito inicia obra, e só depois dela gera parcelas. |
| `already_generated` | As parcelas deste orçamento já existem. Para gerar de novo, cancele todas elas. |
| `entry_paid` | Esta conta já foi paga. Estorne a baixa antes de mudar. |
| `entry_not_paid` | Esta conta ainda não foi paga. |
| `entry_canceled` | Esta conta foi cancelada e fica só no histórico. |
| `entry_from_closing` | Esta conta representa diárias. Para mudar, cancele e feche de novo. |
| `project_closed` | Esta obra está concluída ou cancelada e não recebe mudanças. |
| `invalid_transition` | A situação desta obra já mudou. Atualize a página e escolha de novo. |
| `stage_from_budget` | Etapa do contrato só sai com uma supressão aceita pelo cliente. |
| `stage_in_use` | Esta etapa tem lançamento, diária ou supressão, e por isso fica. |
| `suppression_exceeds` | A supressão passa do que está contratado ou do previsto da etapa. |
| `project_paused` | Obra pausada não recebe diária. |
| `open_work_logs` | Há diárias em aberto nesta obra. Feche ou tire antes de encerrar. |
| `log_closed` | Esta diária já foi fechada. Para corrigir, cancele a conta a pagar dela. |
| `log_of_other` | O campo corrige só as diárias que registrou. Fale com quem cuida da obra. |
| `closing_changed` | Alguma diária mudou depois que você abriu. Confira de novo. |
| `already_member` | Esta pessoa já faz parte da empresa. |
| `invitation_pending` | Já há um convite esperando este e-mail. Cancele o anterior para enviar outro. |
| `owner_protected` | O proprietário só muda pela passagem de propriedade. |
| `self_change` | Você não pode mudar o próprio acesso. |
| `forbidden` | Você não tem acesso a esta ação. Peça a um administrador. |
| `not_found` | Não encontramos o que você pediu. |
| `too_many_attempts` | Muitas tentativas. Espere 15 minutos e tente de novo. |
| `email_quota` | A empresa já enviou o máximo de e-mails de hoje. Tente amanhã. |
| `busy` | Outra ação está alterando este registro. Tente de novo. |
| `validation_error` | Confira os campos marcados. |
| Outro, ou sem resposta | Não foi possível concluir. Confira a conexão e tente de novo. Código {request_id}. |

Erros de campo: `missing` e `string_too_short` → "Preencha este campo." (senha: "Use pelo menos 12 caracteres."); `string_too_long` → "Texto longo demais."; e-mail inválido → "Escreva o e-mail completo, como nome@empresa.com.br."; `due_before_start` → "A entrega precisa vir depois do começo."; `wrong_stage` → "Escolha uma etapa desta obra."; `planned_from_budget` → "Este custo só muda por aditivo ou supressão."; `below_suppressed` → "Fica abaixo do que já foi suprimido."; `future_day` → "Escolha hoje ou um dia que já passou."; `split_too_large` → "Precisa ser menor que o valor da conta."; `installment_too_small` → "Cada parcela precisa ter ao menos um centavo."; `wrong_category` → "Contrato é só para conta a receber."; `too_old` → "O campo registra até 7 dias para trás."; `day_limit` → "Uma diária e meia é o máximo por dia nesta obra."; `worker_archived` → "Este profissional está arquivado."; `end_before_start` → "O fim precisa vir depois do começo."

## Vazios

| Onde | Título | Texto | Ação |
|---|---|---|---|
| Obras, sem nenhuma | Nenhuma obra ainda | Quando um cliente aceita um orçamento, ele vira obra em um clique. Também dá para cadastrar uma obra que já está em andamento. | Cadastrar obra |
| Pessoas, só você | Só você por aqui | Convide a equipe para dividir o trabalho. | Convidar pessoa |
| Convites | Nenhum convite esperando | — | — |

## Confirmações

| Decisão | Título | Consequência | Botões |
|---|---|---|---|
| Remover pessoa | Remover {nome}? | {nome} perde o acesso na próxima ação que fizer. O que registrou continua no histórico. | Remover pessoa · Manter pessoa |
| Cancelar convite | Cancelar o convite de {e-mail}? | O link enviado para de funcionar. | Cancelar convite · Manter convite |
| Passar a propriedade | Passar a propriedade para {nome}? | {nome} passa a ser o proprietário e você vira administrador. | Passar propriedade · Voltar |

## Espera

Depois de 5 segundos sem resposta: "O servidor pode estar acordando. Isso pode levar até um minuto e meio." (RNF-15)
