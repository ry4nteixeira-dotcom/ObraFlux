/** O telefone e o e-mail da empresa, para quem precisa falar com ela. */
import type { components } from '../../lib/api/schema'

type Company = components['schemas']['ProposalCompany']

/** "(11) 90000-0000" para "+5511900000000"; número já com + fica como está. */
export function telOf(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, '')
  return phone.trim().startsWith('+') || digits.length > 11 ? `+${digits}` : `+55${digits}`
}

export function ReachCompany({ lead, company }: { lead: string; company: Company }) {
  const phone = company.phone && (
    <a className="nowrap" href={`tel:${telOf(company.phone)}`}>
      {company.phone}
    </a>
  )
  const email = company.email && <a href={`mailto:${company.email}`}>{company.email}</a>
  if (!phone && !email) return <>Fale com a {company.name} por onde vocês já conversam.</>
  return (
    <>
      {lead} {phone}
      {phone && email && ' ou '}
      {email}.
    </>
  )
}
