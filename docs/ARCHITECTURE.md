# Arquitetura

## 1. Visão geral

Monólito modular: uma API, um banco e um deploy. A aplicação web é servida pela própria API, na mesma origem.

```mermaid
flowchart LR
  V[Visitante] --> L["Landing estática<br/>Cloudflare Pages"]
  U[Equipe] --> A
  C["Cliente final<br/>link público"] --> A
  subgraph A["FastAPI no Render"]
    S["React compilado"]
    API["/api/v1"]
  end
  API -->|"papel obraflux_app, RLS ativo"| DB[("PostgreSQL no Neon")]
  API --> M["E-mail<br/>Resend"]
  G["GitHub Actions"] -->|"migrações, papel dono"| DB
  G -->|deploy| A
```

## 2. Decisões

| # | Decisão | Motivo | Quando rever |
|---|---|---|---|
| D-01 | Monólito modular | Uma equipe e um domínio transacional: aprovar orçamento altera obra e contrato juntos | Equipes independentes ou carga muito desigual |
| D-02 | SPA React servida pela FastAPI | Um deploy, sem CORS e com cookie de primeira parte. Subdomínios gratuitos de provedores diferentes são sites distintos, e navegadores bloqueiam o cookie | Quando a carga de estáticos incomodar |
| D-03 | SPA, não Next.js | Área logada não precisa de SEO, e SSR criaria um segundo backend | Conteúdo público dentro do app |
| D-04 | SQLAlchemy **síncrono** com psycopg 3 | Mais simples de escrever, testar e depurar. O FastAPI executa rotas `def` em threads | Muitas conexões longas simultâneas |
| D-05 | Sessão opaca no banco, em cookie | Revogação imediata. JWT exigiria lista de bloqueio para fazer o mesmo | App nativo ou API de terceiros |
| D-06 | RLS + filtro na aplicação | Duas barreiras para o pior erro possível num SaaS | Não rever |
| D-07 | Sem fila, Redis ou worker | Nada na versão 1 exige processamento longo. E-mail é enviado após o commit e pode ser reenviado | Importações, PDF em lote, cobrança |
| D-08 | PDF pela impressão do navegador | Sem dependência. WeasyPrint exige bibliotecas de sistema difíceis no Windows | Pilotos pedirem arquivo anexado; então avaliar `fpdf2`, que é Python puro |
| D-09 | Tipos do frontend gerados do OpenAPI | O contrato quebra na compilação, não em produção | Não rever |
| D-10 | Sem Docker | Restrição informada. Todas as peças rodam nativamente | Quando houver mais de um serviço |

Docker constava na stack original e **foi retirado** por você não o possuir. Nada na arquitetura impede adicioná-lo depois.

## 3. Stack

Versões estáveis consultadas em 29/12/2026 no npm e no PyPI. A Fase 0 fixa as versões em lockfile após confirmar que funcionam juntas.

| Camada | Escolha |
|---|---|
| Interface | React 19, **TypeScript 5.9**, Vite 8, Tailwind CSS 4 |
| Rotas e dados | React Router 8, TanStack Query 5 |
| Formulários | React Hook Form + Zod 4 |
| Primitivos acessíveis | Base UI (`@base-ui/react`), sem estilo pronto |
| Cliente da API | `openapi-typescript` + `openapi-fetch` |
| API | Python 3.13, FastAPI, Pydantic 2, Uvicorn |
| Dados | SQLAlchemy 2.1, Alembic, psycopg 3 |
| Senhas | argon2-cffi |
| Fotos | Pillow e boto3 (API compatível com S3 do R2) |
| Testes | pytest, Vitest, Playwright |
| Qualidade | Ruff, mypy, ESLint, Prettier |
| Ferramentas | uv e npm |

**TypeScript fica em 5.9**, embora já exista a 7: `openapi-typescript` só aceita a 5.x e `typescript-eslint` não aceita a 7. Rever quando as duas suportarem. Não há biblioteca de estado global: estado do servidor fica no TanStack Query, filtros na URL e o resto no componente.

## 4. Diretórios

```text
obraflux/
├── CLAUDE.md
├── README.md                  # apresentação do produto
├── .github/workflows/
├── docs/
│   └── telas/                 # uma especificação visual por tela
├── specs/                     # Spec Kit: especificação, plano e tarefas por versão
├── backend/
│   ├── pyproject.toml
│   ├── alembic/
│   ├── app/
│   │   ├── main.py
│   │   ├── core/              # config, db, security, errors, logging, money
│   │   └── modules/
│   │       ├── identity/      # usuários, sessões, empresas, convites, permissões
│   │       ├── clients/
│   │       ├── budgets/       # inclui o link público
│   │       ├── projects/      # obras, etapas, acesso de campo
│   │       ├── finance/
│   │       ├── workforce/     # profissionais, diárias, fechamento, atividades
│   │       ├── portal/        # acesso e visão do cliente final
│   │       ├── reports/       # painel, resultado e caixa: só leitura
│   │       └── audit/
│   └── tests/
├── frontend/
│   └── src/
│       ├── app/               # rotas, provedores, layout
│       ├── features/          # espelha os módulos do backend
│       ├── ui/                # componentes do design system
│       ├── lib/               # api gerada, dinheiro, datas
│       └── styles/tokens.css
└── landing/                   # estática e independente do app
```

Cada módulo do backend contém `router.py` (HTTP), `schemas.py` (contratos), `service.py` (regras e transação) e `models.py` (tabelas). `queries.py` aparece quando houver consulta que mereça nome. Não há repositório genérico: a sessão do SQLAlchemy já cumpre esse papel.

## 5. Fronteiras entre módulos

- Um módulo chama o `service` de outro. Nunca importa seus `models` nem escreve em suas tabelas.
- `reports` é a exceção: pode **ler** qualquer tabela, porque painel é cruzamento de dados. Não chama serviços, salvo `audit`, para registrar quem exportou. Outros módulos podem consultá-lo quando precisarem de uma leitura cruzada: `projects` pergunta a ele se há diárias em aberto antes de concluir a obra (RN-13).
- Dependências permitidas, sem ciclos:

```text
identity ← clients ← projects ← finance ← workforce
              ↑          ↑          ↑
              └──────── budgets ────┘        audit ← todos      reports → leitura
```

`budgets` conhece `projects`, pois iniciar obra, aprovar aditivo e aplicar supressão partem do orçamento, e chama `finance` para gerar as parcelas (RF-36). Nem `projects` nem `finance` conhecem `budgets`. `portal` chama os serviços de `budgets`, `projects` e `finance`; ninguém chama `portal`. O fluxo de caixa junta lançamentos, obras canceladas e diárias em aberto, então é uma leitura de `reports` (a rota continua `/finance/cash-flow`). Fotos e alterações pedidas pertencem a `projects`; atribuição e atividades, a `workforce`. Um teste de importação garante essas regras.

## 6. Requisição e transação

1. Middleware gera `request_id` e confere a origem em métodos que alteram dados.
2. A dependência de sessão valida o cookie e abre a transação.
3. A participação ativa é conferida **a cada requisição**, então remover alguém tem efeito imediato.
4. `set_config` define pessoa e empresa para o RLS.
5. A rota declara a permissão exigida e o `service` aplica as regras.
6. Commit único no final; e-mail só depois dele.

O contexto é aplicado no evento de início da transação do SQLAlchemy. Assim, uma segunda transação na mesma sessão também recebe contexto; sem isso, ela veria zero linhas.

Concorrência: `lock_version` em orçamentos; `SELECT ... FOR UPDATE` ao aprovar, iniciar obra, mudar a situação da obra, registrar diárias, dar baixa e fechar diárias.

## 7. Erros e logs

Erros seguem o RFC 9457 (`application/problem+json`), com `code` estável para o frontend. Detalhes em [API.md](API.md).

Logs em JSON na saída padrão: `request_id`, rota, status, duração, empresa e usuário por ID. Nunca corpo, e-mail, documento, cookie ou token. Rastreamento de erro com serviço externo fica para o piloto, com remoção de dados pessoais.

## 8. Desenvolvimento sem Docker

| Opção | Esforço | Vantagem | Limite |
|---|---|---|---|
| **A. PostgreSQL nativo** (recomendada) | Um instalador | Funciona sem internet, testes rápidos, sem cota | Ocupa espaço em disco e roda como serviço |
| **B. Branch no Neon** | Criar conta | Nada para instalar | Precisa de internet; testes mais lentos e consomem cota |
| C. SQLite | Nenhum | — | **Rejeitada:** não tem RLS nem `numeric` exato; os testes validariam outro sistema |
| D. Podman | Similar ao Docker | Compatível com Compose | Resolve o que o projeto não precisa |

Recomendação: use **A**; se o computador for modesto ou a instalação falhar, **B** funciona sem mudar código, só `DATABASE_URL`. As duas podem conviver.

Instalação do PostgreSQL 17:

- Windows: `winget install PostgreSQL.PostgreSQL.17`
- macOS: [Postgres.app](https://postgresapp.com/)
- Linux: pacote da distribuição

São necessários também Git, Node.js 24 (o mínimo é 22.22, exigido pelo React Router 8) e [uv](https://docs.astral.sh/uv/), que instala o próprio Python. No dia a dia são dois terminais: API e Vite, com o Vite encaminhando `/api`.

O CI pode usar o PostgreSQL fornecido pelos executores do GitHub. Nada disso exige Docker no seu computador.

## 9. Hospedagem

### Etapa gratuita: desenvolvimento e piloto

| Peça | Serviço | Limite relevante |
|---|---|---|
| App e API | Render Free | [Dorme após 15 min sem uso e leva cerca de 1 min para voltar; 750 h/mês; 0,1 CPU e 512 MB](https://render.com/docs/free) |
| Banco | Neon Free | [1 GB e 100 CU-h por projeto; suspende após 5 min](https://neon.com/faqs/free-plan-limits-and-quotas) |
| Landing | Cloudflare Pages | [500 builds/mês](https://developers.cloudflare.com/pages/platform/limits) |
| E-mail | Resend Free | [100 por dia, 3.000 por mês](https://resend.com/docs/knowledge-base/resend-sending-limits) |
| Backup do banco | Artefato do GitHub Actions | Cota de armazenamento da conta, 30 dias |
| Fotos | Cloudflare R2 (a decidir) | [10 GB](https://developers.cloudflare.com/r2/pricing/) |
| CI | GitHub Actions | Cota mensal em repositório privado |

Alternativas descartadas:

- **Vercel Hobby:** os termos [restringem a uso pessoal e não comercial](https://vercel.com/docs/v2/platform/fair-use-policy).
- **PostgreSQL gratuito do Render:** [expira 30 dias após a criação](https://render.com/docs/free).
- **Supabase:** bom produto, mas traria autenticação e API próprias, duplicando o que a stack pedida já faz.

**A espera de cerca de 1 minuto é aceitável num piloto combinado e inaceitável para cliente pagante.** O link público de orçamento é o ponto mais sensível, pois é a primeira impressão do cliente final. Não se deve burlar a suspensão com pings artificiais.

**Custo que não é zero:** para enviar e-mail a clientes, o Resend exige um [domínio próprio verificado](https://resend.com/docs/dashboard/domains/introduction). Proposta, convite, confirmação de conta e código do portal dependem disso. O domínio é um custo anual pequeno e a única exceção ao RNF-10; em desenvolvimento não é necessário.

**Fotos:** 10 GB comportam cerca de 30 mil fotos de 300 KB. A CSP libera imagens do R2. A ativação do R2 pede cartão (conferido em 29/12/2026), e nada foi ativado. O backup do banco fica no GitHub (decidido em 30/12/2026); o das fotos será decidido na Fase 10.

### Regra de saída do gratuito

Antes do primeiro cliente pagante, ou se o piloto reclamar de lentidão, migrar API e banco para planos pagos. Muda o plano, não a arquitetura. Os preços devem ser conferidos nesse momento.

### Região

Render [não opera no Brasil](https://render.com/docs/regions); o Neon [opera em São Paulo](https://neon.com/docs/introduction/regions). Separar os dois faria cada consulta atravessar o continente. Por isso ambos ficam no **leste dos EUA**. Isso é transferência internacional de dados pessoais e está tratado em [SECURITY.md](SECURITY.md). Se dados no Brasil forem exigência, a hospedagem gratuita da API precisa ser reavaliada.

### Entrega

```text
pull request → lint, tipos, testes, build
main → os mesmos testes → migração com papel dono → deploy no Render → verificação de saúde
```

- As migrações rodam no GitHub Actions. O Render nunca recebe a credencial do dono.
- A migração precisa ser compatível com a versão anterior do código, que segue no ar por alguns minutos.
- Reversão: reimplantar a versão anterior. O banco só avança.
- **A confirmar na Fase 0:** o ambiente Python do Render conseguir compilar também o frontend. Plano B: compilar no GitHub Actions e implantar o resultado.

## 10. Configuração

| Variável | Onde | Conteúdo |
|---|---|---|
| `DATABASE_URL` | App | Papel `obraflux_app` |
| `MIGRATION_DATABASE_URL` | Só CI e computador local | Papel dono |
| `APP_ENV`, `APP_ORIGIN` | App | Ambiente e origem permitida |
| `DIAG_ENABLED` | App | Liga a rota de medição. Desligada por padrão |
| `CLIENT_IP_HOPS` | App | Quantos proxies confiáveis há antes da API (0 a 5). Com 0, `X-Forwarded-For` é ignorado |
| `PUBLIC_LINK_KEY`, `THROTTLE_KEY` | App | Chaves HMAC, distintas por ambiente |
| `RESEND_API_KEY`, `EMAIL_FROM` | App | Vazias em desenvolvimento: o e-mail é impresso no terminal |
| `ALERT_EMAIL` | App | Opcional: recebe o aviso de erro inesperado, no máximo um por hora |
| `STORAGE_ENDPOINT`, `STORAGE_BUCKET`, `STORAGE_KEY_ID`, `STORAGE_SECRET` | App | R2. Vazias em desenvolvimento: fotos vão para uma pasta local |

Tudo é validado ao iniciar; valor ausente impede a subida. O repositório contém apenas `.env.example`.

## 11. Testes

| Nível | O que cobre | Ferramenta |
|---|---|---|
| Unidade | Dinheiro, arredondamento, parcelas, transições, margem | pytest, Vitest |
| Integração | Serviços e rotas em **PostgreSQL real**, com o papel `obraflux_app` | pytest |
| Isolamento | Para cada rota: empresa B tenta ler e alterar dado da empresa A | pytest parametrizado |
| Permissão | Matriz de REQUIREMENTS, seção 3, papel por papel | pytest parametrizado |
| Concorrência | Aprovar duas vezes, iniciar duas vezes, fechar duas vezes | pytest com duas conexões |
| Componente | Estados e formulários | Vitest + Testing Library |
| Ponta a ponta | O ciclo do núcleo e os acessos negados | Playwright + axe |

Testes nunca rodam como dono do banco: nesse papel o RLS é ignorado e o teste de isolamento passaria sem provar nada. Não há meta de cobertura geral; há obrigação de cobrir toda RN e todo SEC.
