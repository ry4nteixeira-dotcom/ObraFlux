# ObraFlux

**Saiba a margem de cada obra antes de ela acabar.**

Sistema para pequenas empresas de obra e reforma: orçamento, proposta online com aceite do cliente, acompanhamento da obra, equipe e financeiro em um só lugar.

[Abrir o sistema](https://obraflux.onrender.com) · [Conhecer pela página de apresentação](https://obraflow.ry4nteixeira.workers.dev)

## A dor

Em uma pequena empresa de obra ou reforma, o orçamento nasce numa planilha, a aprovação acontece no WhatsApp, a despesa fica no bolso e a diária vai para um caderno. No meio da obra, ninguém sabe responder: **do que eu cobrei, quanto já foi e quanto sobra?** A resposta só chega no fim, quando não há mais o que corrigir.

## Como o ObraFlux resolve

O que é digitado no orçamento acompanha a obra até o resultado, sem digitar de novo. Quando o custo corre na frente do serviço, a etapa avisa.

<img src="landing/img/trena.webp" alt="Aviso de que a alvenaria pede atenção: 21% do serviço feito e 37% do custo previsto já comprometido.">

<p>
  <img src="landing/img/orcamento.webp" width="260" alt="Orçamento no celular, com total, custo, lucro previsto e margem.">
  <img src="landing/img/proposta.webp" width="260" alt="Proposta aceita pelo cliente, sem nenhum custo à mostra.">
  <img src="landing/img/hoje.webp" width="260" alt="Registro do dia na obra: etapa em 40% e quem trabalhou nela.">
</p>

- **Preço sabendo o que sobra.** Material e mão de obra por etapa; total, lucro e margem mudam enquanto você digita.
- **Aceite sem confusão.** O cliente abre um link, sem criar conta, vê o preço e o que está incluído e responde. O seu custo nunca aparece. O aceite não é uma assinatura digital certificada.
- **Obra sob controle.** O orçamento aceito vira obra, com etapas, prazos e progresso. Pedidos de mudança, aditivos e supressões ficam registrados e ajustam o contrato.
- **Dia registrado no canteiro.** Quem trabalhou e até onde a etapa chegou, em poucos toques no celular. O fechamento das diárias vira conta a pagar.
- **Dinheiro no lugar certo.** Parcelas, contas a pagar e a receber, fluxo de caixa com saldo previsto e exportação em planilha.
- **Resultado à vista.** O painel mostra primeiro as obras que pedem atenção, com custo previsto contra o real e a margem de cada uma.
- **Cada um vê o que precisa.** Os dados de uma empresa ficam separados dos das outras, quem está no campo não vê valores e a conta aceita verificação em duas etapas.

## Tecnologias

- **Servidor:** Python, FastAPI, SQLAlchemy e PostgreSQL, com os dados de cada empresa isolados no banco (row level security).
- **Interface:** React, TypeScript, Vite e TanStack Query.
- **Testes:** pytest, Vitest e Playwright em Chromium, Firefox e WebKit.

Para rodar no seu computador, veja [docs/RODAR.md](docs/RODAR.md). Mais detalhes em [arquitetura](docs/ARCHITECTURE.md), [banco de dados](docs/DATABASE.md) e [segurança](docs/SECURITY.md).

---

Projeto de portfólio. Empresas, pessoas e valores das telas são fictícios.
