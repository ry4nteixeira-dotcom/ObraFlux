/** Os textos de docs/telas/textos.md. A tela escolhe pelo `code` da API. */
import { ApiError } from './api/call'
import type { components } from './api/schema'

export type Role = components['schemas']['OrganizationRef']['role']

export const ROLE_NAMES: Record<Role, string> = {
  owner: 'Proprietário',
  admin: 'Administrador',
  manager: 'Gestor',
  field: 'Campo',
}

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'E-mail ou senha não conferem.',
  email_in_use: 'Já existe uma conta com este e-mail. Entre ou redefina a senha.',
  invalid_token: 'Este link não vale mais. Peça um novo.',
  login_required: 'Este e-mail já tem conta. Entre para aceitar o convite.',
  email_mismatch: 'O convite é de outro e-mail. Saia e entre com o e-mail convidado.',
  email_not_verified: 'Confirme seu e-mail antes de convidar pessoas ou enviar orçamentos.',
  already_member: 'Esta pessoa já faz parte da empresa.',
  invitation_pending:
    'Já há um convite esperando este e-mail. Cancele o anterior para enviar outro.',
  owner_protected: 'O proprietário só muda pela passagem de propriedade.',
  self_change: 'Você não pode mudar o próprio acesso.',
  forbidden: 'Você não tem acesso a esta ação. Peça a um administrador.',
  not_found: 'Não encontramos o que você pediu.',
  too_many_attempts: 'Muitas tentativas. Espere um pouco e tente de novo.',
  email_quota: 'A empresa já enviou o máximo de e-mails de hoje. Tente amanhã.',
  busy: 'Outra ação está alterando este registro. Tente de novo.',
  amount_too_large: 'Nenhum valor pode passar de R$ 999.999.999,99.',
  client_archived: 'Este cliente está arquivado. Escolha outro ou desarquive este.',
  stale_version: 'Alguém salvou antes de você. Carregue a versão nova.',
  budget_not_editable: 'Este orçamento já foi enviado. Para mudar, crie uma revisão.',
  budget_not_deletable: 'Só se exclui rascunho da primeira revisão. Os demais são histórico.',
  budget_not_revisable: 'Este orçamento não aceita revisão. Abra a versão mais nova.',
  budget_not_open: 'Este orçamento não espera mais resposta.',
  budget_decided: 'Esta proposta já foi respondida.',
  budget_expired: 'Esta proposta venceu. Crie uma revisão com validade nova.',
  budget_superseded: 'Existe uma versão mais nova desta proposta.',
  client_without_email: 'Este cliente não tem e-mail cadastrado. Copie o link.',
  nothing_to_notify: 'Não há aviso para enviar.',
  budget_not_ready: 'Só orçamento aceito inicia obra, e só depois dela gera parcelas.',
  already_generated:
    'As parcelas deste orçamento já existem. Para gerar de novo, cancele todas elas.',
  entry_paid: 'Esta conta já foi paga. Estorne a baixa antes de mudar.',
  entry_not_paid: 'Esta conta ainda não foi paga.',
  entry_canceled: 'Esta conta foi cancelada e fica só no histórico.',
  project_paused: 'Obra pausada não recebe diária.',
  open_work_logs: 'Há diárias em aberto nesta obra. Feche ou tire antes de encerrar.',
  log_closed: 'Esta diária já foi fechada. Para corrigir, cancele a conta a pagar dela.',
  log_of_other: 'O campo corrige só as diárias que registrou. Fale com quem cuida da obra.',
  closing_changed: 'Alguma diária mudou depois que você abriu. Confira de novo.',
  entry_from_closing: 'Esta conta representa diárias. Para mudar, cancele e feche de novo.',
  project_closed: 'Esta obra está concluída ou cancelada e não recebe mudanças.',
  invalid_transition: 'A situação desta obra já mudou. Atualize a página e escolha de novo.',
  stage_from_budget: 'Etapa do contrato só sai com uma supressão aceita pelo cliente.',
  stage_in_use: 'Esta etapa tem lançamento, diária ou supressão, e por isso fica.',
  suppression_exceeds: 'A supressão passa do que está contratado ou do previsto da etapa.',
  validation_error: 'Confira os campos marcados.',
  second_factor_required: 'Escreva o código do aplicativo autenticador.',
  invalid_second_factor: 'Código não confere. Use o atual do aplicativo ou um de recuperação.',
  two_factor_already_on: 'A segunda etapa já está ligada. Atualize a página.',
}

export function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    const known = MESSAGES[error.code]
    if (known) return known
    const code = error.requestId ? ` Código ${error.requestId}.` : ''
    return `Não foi possível concluir. Confira a conexão e tente de novo.${code}`
  }
  return 'Não foi possível concluir. Tente de novo.'
}

export function fieldMessage(field: string, code: string): string {
  if (code === 'common_password') return 'Esta senha é muito usada. Escolha outra.'
  if (code === 'wrong_password') return 'A senha não confere.'
  if (code === 'invalid_code') return 'Código não confere. Veja o código atual no aplicativo.'
  if (code === 'string_too_long') return 'Texto longo demais.'
  if (field === 'password' && (code === 'string_too_short' || code === 'missing')) {
    return 'Use pelo menos 12 caracteres.'
  }
  if (field === 'email') return 'Escreva o e-mail completo, como nome@empresa.com.br.'
  if (code === 'decimal_text') return 'Escreva um valor como 1.250,90.'
  if (code === 'must_be_positive') return 'Precisa ser maior que zero.'
  if (code === 'amount_too_large') return 'O máximo é R$ 999.999.999,99.'
  if (code === 'too_old') return 'O campo registra até 7 dias para trás.'
  if (code === 'day_limit') return 'Uma diária e meia é o máximo por dia nesta obra.'
  if (code === 'worker_archived') return 'Este profissional está arquivado.'
  if (code === 'end_before_start') return 'O fim precisa vir depois do começo.'
  if (code === 'future_day') return 'Escolha hoje ou um dia que já passou.'
  if (code === 'split_too_large') return 'Precisa ser menor que o valor da conta.'
  if (code === 'installment_too_small') return 'Cada parcela precisa ter ao menos um centavo.'
  if (code === 'wrong_category') return 'Contrato é só para conta a receber.'
  if (code === 'due_before_start') return 'A entrega precisa vir depois do começo.'
  if (code === 'wrong_stage') return 'Escolha uma etapa desta obra.'
  if (code === 'planned_from_budget') return 'Este custo só muda por aditivo ou supressão.'
  if (code === 'below_suppressed') return 'Fica abaixo do que já foi suprimido.'
  if (code.startsWith('date')) return 'Escolha uma data válida.'
  if (code === 'string_too_short' || code === 'missing') return 'Preencha este campo.'
  return 'Confira este campo.'
}
