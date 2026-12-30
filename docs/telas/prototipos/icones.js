// Ícones dos protótipos, desenhados em 20 × 20 com traço de 2 (DESIGN_SYSTEM §5). Este script vem
// logo depois de <body>; as telas usam <svg class="icon"><use href="#i-nome" /></svg>.
;(() => {
  const drawings = {
    painel: 'M3 3h6v7H3zM13 3h4v4h-4zM13 11h4v6h-4zM3 14h6v3H3z',
    obras: 'M3 17V9l7-6 7 6v8h-4v-5H7v5H3Z',
    orcamentos: 'M4.5 2.5h11v15h-11zM8 6.5h4M8 10.5h.01M12 10.5h.01M8 14h.01M12 14h.01',
    financeiro: 'M2.5 4.5h15v11h-15zM10 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
    hoje: 'M3 5h14v12H3zM3 9h14M7 2.5V6M13 2.5V6',
    mais: 'M4 10h.01M10 10h.01M16 10h.01',
    atencao: 'M10 3 18 17H2L10 3Zm0 5v4m0 2.5v.5',
    feito: 'm4 10.5 4 4 8-9',
    espera: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM10 6.5V10l2.5 1.5',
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
    substituido: 'M4 8.5A6.25 6.25 0 0 1 15.5 7M16 3.5V7h-3.5M16 11.5A6.25 6.25 0 0 1 4.5 13M4 16.5V13h3.5',
    pausa: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM8 7.5v5M12 7.5v5',
    pessoa: 'M10 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM3.5 17.5a6.5 6.5 0 0 1 13 0',
  }
  const SVG = 'http://www.w3.org/2000/svg'
  const sprite = document.createElementNS(SVG, 'svg')
  sprite.setAttribute('class', 'sprite')
  sprite.setAttribute('aria-hidden', 'true')
  for (const [name, drawing] of Object.entries(drawings)) {
    const symbol = document.createElementNS(SVG, 'symbol')
    symbol.id = `i-${name}`
    symbol.setAttribute('viewBox', '0 0 20 20')
    const path = document.createElementNS(SVG, 'path')
    path.setAttribute('d', drawing)
    if (name === 'mais') path.setAttribute('stroke-width', '3')
    symbol.append(path)
    sprite.append(symbol)
  }
  document.body.prepend(sprite)
})()
