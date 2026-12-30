/** Ícones em linha, desenhados em 20 × 20 (DESIGN_SYSTEM §5). */
const PATHS = {
  atencao: 'M10 3 18 17H2L10 3Zm0 5v4m0 2.5v.5',
  feito: 'm4 10.5 4 4 8-9',
  espera: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM10 6.5V10l2.5 1.5',
  inicio: 'M3 17V9l7-6 7 6v8h-4v-5H7v5H3Z',
  pessoas:
    'M7.5 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 17a5.5 5.5 0 0 1 11 0M13 4a3 3 0 0 1 0 5M15.5 12.5A5.5 5.5 0 0 1 18 17',
  empresa: 'M4 17.5v-15h9v15M13 8h3v9.5M2 17.5h16M7 6h3M7 9.5h3M7 13h3',
  conta: 'M10 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM3.5 17.5a6.5 6.5 0 0 1 13 0',
  painel: 'M3 3h6v7H3zM13 3h4v4h-4zM13 11h4v6h-4zM3 14h6v3H3z',
  obras: 'M3 17V9l7-6 7 6v8h-4v-5H7v5H3Z',
  orcamentos: 'M4.5 2.5h11v15h-11zM8 6.5h4M8 10.5h.01M12 10.5h.01M8 14h.01M12 14h.01',
  financeiro: 'M2.5 4.5h15v11h-15zM10 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  hoje: 'M3 5h14v12H3zM3 9h14M7 2.5V6M13 2.5V6',
  mais: 'M4 10h.01M10 10h.01M16 10h.01',
  abrir: 'm6 8 4 4 4-4',
  seguir: 'm8 5 5 5-5 5',
  voltar: 'm12 5-5 5 5 5',
  somar: 'M10 4v12M4 10h12',
  tirar: 'M4 10h12',
  fechar: 'm5 5 10 10M15 5 5 15',
  imprimir: 'M6 7V2.5h8V7M6 14H3V7h14v7h-3M6 11.5h8v6H6z',
  lixeira: 'M3.5 5.5h13M8 5V2.5h4V5M5 5.5l1 12h8l1-12',
  lapis: 'm3.5 16.5 1-4L13 4a2 2 0 0 1 3 3l-8.5 8.5-4 1Z',
  enviar: 'M17 3 3 8.5l5.5 3L11.5 17 17 3ZM8.5 11.5 17 3',
  aprovado: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM7 10.2l2 2 4-4.2',
  recusado: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM7.75 7.75l4.5 4.5M12.25 7.75l-4.5 4.5',
  substituido:
    'M4 8.5A6.25 6.25 0 0 1 15.5 7M16 3.5V7h-3.5M16 11.5A6.25 6.25 0 0 1 4.5 13M4 16.5V13h3.5',
  geral: 'M3 16V7a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v9M3 16h14M10 11.5V9.5M7 16v-2a3 3 0 0 1 6 0v2',
  etapas: 'M2.5 4.5h8M5.5 10h9M9.5 15.5h8',
  lancamentos: 'M4.5 3h11v14.5L12.75 16 10 17.5 7.25 16 4.5 17.5V3ZM8 7h4M8 10.5h4',
  aditivos: 'M4.5 2.5H12l3.5 3.5v11.5h-11zM10 8.5v5M7.5 11h5',
  pedidos: 'M3 3.5h14V13H9.5L6 16.5V13H3z',
  ver: 'M2 10s3-5.5 8-5.5 8 5.5 8 5.5-3 5.5-8 5.5S2 10 2 10ZM10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  pausa: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM8 7.5v5M12 7.5v5',
}

export type IconName = keyof typeof PATHS

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} strokeWidth={name === 'mais' ? 3 : undefined} />
    </svg>
  )
}
