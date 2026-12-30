# Como rodar

Os passos abaixo foram repetidos em 29/12/2026 num clone limpo em Linux, com um PostgreSQL 16 recém-criado. No CI rodam com PostgreSQL 17. Em 29/12/2026 a API e a interface também subiram no Windows 10, com o banco no Neon. **Os testes não foram rodados no Windows, e o macOS não foi testado.**

### 1. Programas necessários

Instale [Git](https://git-scm.com/downloads), [uv](https://docs.astral.sh/uv/getting-started/installation/) (ele baixa o Python certo), [Node.js 24](https://nodejs.org/) (mínimo 22.22) e [PostgreSQL 17](https://www.postgresql.org/download/). Sem Docker e sem conta paga. Opções por sistema em [ARCHITECTURE.md](ARCHITECTURE.md), seção 8.

### 2. Baixar e configurar

```bash
git clone https://github.com/ry4nteixeira-dotcom/obraflux.git
```

```bash
cd obraflux
```

```bash
cp .env.example .env
```

Abra o `.env` e troque as duas senhas:

- a de `postgres` é a que você definiu ao instalar o PostgreSQL. Se ela tiver símbolos, escreva-os em código de URL: `@` vira `%40`, `#` vira `%23`, `:` vira `%3A` e `/` vira `%2F`;
- a de `obraflux_app` você escolhe agora. Use só letras e números.

**Sem PostgreSQL na máquina:** crie um ramo `dev` no Neon e use em `DATABASE_URL` o usuário `obraflux_app` com o endereço desse ramo (com `-pooler`). A linha termina em `sslmode=require`, sem sobras do exemplo. Pule o preparo do banco local, pois `scripts.setup_local_db` só aceita banco local. No Prompt de Comando do Windows, se a janela mostrar "Selecionar", aperte Enter.

### 3. API

Na pasta `backend`, instale as dependências:

```bash
uv sync
```

Crie os bancos de desenvolvimento e de teste (pode repetir sem perder dados):

```bash
uv run --env-file ../.env python -m scripts.setup_local_db
```

Suba a API e deixe este terminal aberto:

```bash
uv run --env-file ../.env uvicorn app.main:create_app --factory
```

Ela responde em <http://localhost:8000/api/v1/health>.

### 4. Interface

Em outro terminal, na pasta `frontend`:

```bash
npm ci
```

```bash
npm run dev
```

Abra <http://localhost:5173>. A página deve mostrar que o servidor respondeu.

### Testes e conferências

Na pasta `backend` (o teste da auditoria precisa de internet e da interface já instalada):

```bash
uv run --env-file ../.env pytest
```

```bash
uv run ruff check .
```

```bash
uv run ruff format --check .
```

```bash
uv run mypy
```

Na pasta `frontend`:

```bash
npm test
```

```bash
npm run lint
```

```bash
npm run format:check
```

```bash
npm run typecheck
```

O teste de ponta a ponta usa a interface compilada. Na primeira vez, instale os navegadores (este comando foi executado só no CI):

```bash
npx playwright install --with-deps chromium firefox webkit
```

```bash
npm run build
```

```bash
npm run e2e
```

### Depois de mudar o código

Mudou uma rota: gere de novo os tipos da interface, na pasta `backend`:

```bash
uv run python -m scripts.export_openapi
```

Chegou uma migração nova: aplique, na pasta `backend`:

```bash
uv run --env-file ../.env alembic upgrade head
```
