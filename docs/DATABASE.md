# Banco de dados

PostgreSQL 17 (Neon, CI e computador local). Este documento é a referência do modelo; a partir da Fase 0, as migrações Alembic passam a ser a fonte executável e este arquivo explica o porquê.

## 1. Decisões

| Decisão | Motivo | Alternativa rejeitada |
|---|---|---|
| Banco único, schema único, `organization_id` em toda tabela de negócio | Uma migração, um backup, custo zero por cliente novo | Schema ou banco por cliente: multiplica migrações e conexões |
| Row Level Security (RLS) além do filtro na aplicação | Um `WHERE` esquecido devolve zero linhas, em vez de dados de outra empresa | Só filtro na aplicação: um único erro vaza dados |
| Chave estrangeira composta `(organization_id, id)` | Checagens de FK ignoram RLS. Sem isso, uma linha da empresa A poderia apontar para a empresa B | FK simples |
| `numeric` para dinheiro | Aritmética exata, legível em SQL | `float` erra centavos; centavos inteiros complicam quantidades fracionadas |
| UUID gerado pelo cliente ou pelo servidor | IDs não enumeráveis; repetir um envio não duplica o lançamento | Sequencial global expõe volume de negócio |
| Situações com data são derivadas (`vencido`, `expirado`) | Não exige tarefa agendada e nunca fica desatualizado | Coluna atualizada por cron |
| Texto com `CHECK` no lugar de `ENUM` | Alterar valores é uma migração simples | `ENUM` nativo é rígido para remover valores |

## 2. Relacionamentos

```mermaid
erDiagram
  organizations ||--o{ memberships : possui
  users ||--o{ memberships : participa
  users ||--o{ sessions : abre
  organizations ||--o{ invitations : envia
  organizations ||--o{ clients : cadastra
  clients ||--o{ budgets : recebe
  budgets ||--o{ budget_stages : contem
  budget_stages ||--o{ budget_items : contem
  clients ||--o{ projects : contrata
  projects ||--o{ budgets : "contrato e aditivos"
  projects ||--o{ project_stages : divide
  budget_stages ||--o| project_stages : origina
  projects ||--o{ project_members : "acesso de campo"
  memberships ||--o{ project_members : recebe
  projects ||--o{ finance_entries : acumula
  workers ||--o{ work_logs : registra
  projects ||--o{ work_logs : consome
  finance_entries ||--o{ work_logs : "fecha diarias"
```

`clients`, `projects`, `workers` e as demais tabelas de negócio também pertencem a `organizations` (omitido no diagrama).

## 3. Papéis de banco

| Papel | Uso | RLS |
|---|---|---|
| Dono (`neondb_owner` no Neon, `postgres` local) | Só migrações e backup | Ignora |
| `obraflux_app` | A aplicação, sempre | Aplica |

No Neon, o papel padrão tem `BYPASSRLS`. **Se a aplicação conectar com ele, todo o isolamento deste documento deixa de existir sem nenhum erro visível.** Por isso a API verifica o próprio papel ao iniciar e se recusa a subir caso ele ignore RLS (SEC-03).

A senha não vai na migração: o papel é criado uma vez por ambiente, por um script operacional.

```sql
create role obraflux_app login nosuperuser nocreatedb nocreaterole nobypassrls;
grant usage on schema public to obraflux_app;

-- Tempos máximos da aplicação (RNF-12). Não afetam o papel das migrações.
alter role obraflux_app set statement_timeout = '5s';
alter role obraflux_app set lock_timeout = '3s';
alter role obraflux_app set idle_in_transaction_session_timeout = '10s';
```

## 4. Contexto da requisição

Cada requisição autenticada usa **uma** transação, que começa com:

```text
select set_config('app.user_id', :user_id, true), set_config('app.org_id', :org_id, true);
```

O terceiro argumento (`true`) limita o valor à transação. Assim ele não sobra para a próxima requisição que reutilizar a conexão, inclusive com o pooler do Neon em modo transação. Sem contexto, as funções abaixo devolvem `NULL` e nenhuma linha é visível.

```sql
create function current_org_id() returns uuid language sql stable
  as $$ select nullif(current_setting('app.org_id', true), '')::uuid $$;

create function current_user_id() returns uuid language sql stable
  as $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;
```

## 5. Identidade e acesso

```sql
create table organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 2 and 120),
  document    text,                              -- CNPJ ou CPF, só dígitos e letras
  phone       text,
  email       text,
  timezone    text not null default 'America/Sao_Paulo',
  cash_opening_balance  numeric(14,2),                -- RN-37
  cash_opening_date     date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check ((cash_opening_balance is null) = (cash_opening_date is null))
);

create table users (
  id                 uuid primary key default gen_random_uuid(),
  email              text not null,
  name               text not null,
  password_hash      text not null,              -- Argon2id
  email_verified_at  timestamptz,
  totp_nonce         bytea,                      -- SEC-28 (migração 0008)
  totp_enabled_at    timestamptz,
  totp_last_step     bigint,                     -- um código vale uma vez
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
-- sem RLS, como users: não pertence a uma empresa
create table user_recovery_codes (
  code_hash  bytea primary key,
  user_id    uuid not null references users(id) on delete cascade,
  used_at    timestamptz
);
create unique index users_email_uq on users (lower(email));

create table memberships (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id),
  user_id          uuid not null references users(id),
  role             text not null check (role in ('owner','admin','manager','field')),
  disabled_at      timestamptz,
  created_at       timestamptz not null default now(),
  unique (organization_id, user_id),
  unique (organization_id, id)
);
create index memberships_user_idx on memberships (user_id);
-- No máximo um proprietário ativo; a aplicação garante que nunca fique sem nenhum.
create unique index memberships_one_owner_uq on memberships (organization_id)
  where role = 'owner' and disabled_at is null;

create table sessions (
  id               uuid primary key default gen_random_uuid(),
  token_hash       bytea not null unique,        -- SHA-256; o token nunca é gravado
  user_id          uuid not null references users(id) on delete cascade,
  organization_id  uuid references organizations(id),   -- empresa ativa
  created_at       timestamptz not null default now(),
  last_seen_at     timestamptz not null default now(),
  expires_at       timestamptz not null
);
create index sessions_user_idx on sessions (user_id);

create table user_tokens (
  token_hash  bytea primary key,
  user_id     uuid not null references users(id) on delete cascade,
  purpose     text not null check (purpose in ('verify_email','reset_password')),
  expires_at  timestamptz not null,
  used_at     timestamptz
);

create table auth_throttle (                     -- limite de tentativas; sobrevive a reinício
  key_hash      bytea not null,                  -- HMAC de ação + e-mail ou IP
  window_start  timestamptz not null,
  attempts      integer not null default 1,
  primary key (key_hash, window_start)
);

create table invitations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id),
  email            text not null,
  role             text not null check (role in ('admin','manager','field')),
  token_hash       bytea not null unique,
  invited_by       uuid not null references users(id),
  expires_at       timestamptz not null,
  accepted_at      timestamptz,
  revoked_at       timestamptz,
  created_at       timestamptz not null default now()
);
create unique index invitations_pending_uq on invitations (organization_id, lower(email))
  where accepted_at is null and revoked_at is null;

create table org_counters (                      -- numeração por empresa, sem corrida
  organization_id  uuid not null references organizations(id),
  kind             text not null check (kind in ('budget','project')),
  last_value       integer not null default 0,
  primary key (organization_id, kind)
);
```

O próximo número sai de um único comando atômico: `insert ... on conflict do update set last_value = org_counters.last_value + 1 returning last_value`.

## 6. Clientes e obras

```sql
create table clients (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id),
  name             text not null check (length(trim(name)) between 2 and 160),
  document         text,
  email            text,
  phone            text,
  address          text,
  notes            text,
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, id)
);
create index clients_name_idx on clients (organization_id, lower(name));

create table projects (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid not null references organizations(id),
  number                integer not null,
  client_id             uuid not null,
  name                  text not null check (length(trim(name)) between 2 and 160),
  address               text,
  status                text not null default 'planned'
                        check (status in ('planned','active','paused','completed','canceled')),
  -- Valor contratado fora do ObraFlux, para obras que já estavam em andamento.
  base_contract_amount  numeric(14,2) not null default 0 check (base_contract_amount >= 0),
  starts_on             date,
  due_on                date,
  completed_on          date,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, id, client_id),          -- alvo do FK que amarra o cliente do aditivo
  unique (organization_id, number),
  foreign key (organization_id, client_id) references clients (organization_id, id),
  check (due_on is null or starts_on is null or due_on >= starts_on),
  check ((status = 'completed') = (completed_on is not null))
);
create index projects_status_idx on projects (organization_id, status);
create index projects_client_idx on projects (organization_id, client_id);

create table project_members (                   -- só o papel 'field' depende desta tabela
  organization_id  uuid not null references organizations(id),
  project_id       uuid not null,
  membership_id    uuid not null,
  primary key (project_id, membership_id),
  foreign key (organization_id, project_id) references projects (organization_id, id),
  foreign key (organization_id, membership_id) references memberships (organization_id, id)
);
```

## 7. Orçamentos

Cada revisão é uma linha. Enviar congela a linha; mudar algo depois disso cria a revisão seguinte.

```sql
create table budgets (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references organizations(id),
  number             integer not null,
  revision           integer not null default 1 check (revision >= 1),
  client_id          uuid not null,
  project_id         uuid,                       -- preenchido ao iniciar a obra ou ao criar aditivo
  is_addendum        boolean not null default false,
  is_deduction       boolean not null default false,  -- supressão (RN-45)
  title              text not null check (length(trim(title)) between 2 and 160),
  status             text not null default 'draft'
                     check (status in ('draft','sent','approved','rejected','superseded')),
  markup_percent     numeric(6,2) not null default 0 check (markup_percent between 0 and 999.99),
  discount_amount    numeric(14,2) not null default 0 check (discount_amount >= 0),
  cost_total         numeric(14,2) not null default 0 check (cost_total >= 0),
  price_total        numeric(14,2) not null default 0 check (price_total >= 0),
  valid_until        date,
  terms              text,
  share_nonce        bytea,
  share_token_hash   bytea unique,
  sent_at            timestamptz,
  sent_by            uuid references users(id),   -- recebe o aviso da decisão (RF-37)
  email_sent_at      timestamptz,                -- último envio da proposta (RF-24)
  decision_notified_at timestamptz,              -- nulo após decisão externa = aviso pendente
  decided_at         timestamptz,
  decided_by_name    text,                       -- quem aceitou ou recusou
  decided_via        text check (decided_via in ('public_link','internal')),
  decision_note      text,
  installment_group  uuid,                       -- parcelas já geradas (RN-40)
  lock_version       integer not null default 1,
  created_by         uuid not null references users(id),
  updated_by         uuid not null references users(id),   -- "Fulano salvou antes de você"
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, number, revision),
  foreign key (organization_id, client_id) references clients (organization_id, id),
  foreign key (organization_id, project_id, client_id)
    references projects (organization_id, id, client_id),   -- aditivo não troca de cliente
  check (not is_addendum or project_id is not null),
  check (not is_deduction or is_addendum),
  check (status = 'draft' or (sent_at is not null and sent_by is not null)),
  check (status not in ('approved','rejected')
         or (decided_at is not null and decided_by_name is not null and decided_via is not null))
);
create unique index budgets_one_approved_uq on budgets (organization_id, number)
  where status = 'approved';
create unique index budgets_one_open_uq on budgets (organization_id, number)
  where status in ('draft','sent');
create index budgets_client_idx on budgets (organization_id, client_id);
create index budgets_project_idx on budgets (organization_id, project_id);

create table budget_stages (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id),
  budget_id        uuid not null,
  position         integer not null check (position >= 0),
  name             text not null,
  unique (organization_id, id),
  unique (budget_id, position) deferrable initially deferred,
  foreign key (organization_id, budget_id) references budgets (organization_id, id) on delete cascade
);

create table budget_items (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id),
  stage_id         uuid not null,
  position         integer not null check (position >= 0),
  category         text not null
                   check (category in ('material','labor','equipment','subcontract','other')),
  description      text not null,
  unit             text not null,                -- m2, m, un, vb, h, dia...
  quantity         numeric(14,4) not null check (quantity > 0),
  unit_cost        numeric(14,2) not null check (unit_cost >= 0),
  line_cost        numeric(14,2) not null check (line_cost >= 0),
  line_price       numeric(14,2) not null check (line_price >= 0),
  unique (organization_id, id),
  unique (stage_id, position) deferrable initially deferred,
  foreign key (organization_id, stage_id) references budget_stages (organization_id, id) on delete cascade
);
create index budget_items_stage_idx on budget_items (organization_id, stage_id);

create table project_stages (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id),
  project_id       uuid not null,
  budget_stage_id  uuid,                         -- origem, quando veio de orçamento
  position         integer not null check (position >= 0),
  name             text not null,
  planned_cost     numeric(14,2) not null default 0 check (planned_cost >= 0),
  progress         integer not null default 0 check (progress between 0 and 100),
  progress_updated_at timestamptz,               -- muda só quando o progresso muda
  starts_on        date,
  due_on           date,
  updated_at       timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, project_id, id),
  unique (organization_id, budget_stage_id),
  unique (project_id, position) deferrable initially deferred,
  foreign key (organization_id, project_id) references projects (organization_id, id),
  foreign key (organization_id, budget_stage_id) references budget_stages (organization_id, id)
);
```

`unique (organization_id, budget_stage_id)` impede que a mesma etapa aprovada entre duas vezes na obra, mesmo com clique duplo.

Numa supressão (RN-45), cada etapa do orçamento aponta a etapa da obra que encolhe:

```sql
alter table budget_stages add column target_stage_id uuid,
  add foreign key (organization_id, target_stage_id)
    references project_stages (organization_id, id);
```

A aplicação exige o alvo só em supressão e confere que é da mesma obra. O `check` de `planned_cost >= 0` impede previsto negativo.

## 8. Financeiro e equipe

```sql
create table finance_entries (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references organizations(id),
  direction          text not null check (direction in ('payable','receivable')),
  origin             text not null default 'manual' check (origin in ('manual','closing')),
  project_id         uuid,                       -- nulo = despesa ou receita da empresa
  stage_id           uuid,
  client_id          uuid,
  category           text not null check (category in
                     ('material','labor','equipment','subcontract','tax','overhead','contract','other')),
  description        text not null check (length(trim(description)) between 2 and 200),
  counterparty       text,                       -- fornecedor ou favorecido
  amount             numeric(14,2) not null check (amount > 0),
  issued_on          date not null,
  due_on             date not null,
  paid_on            date,                       -- quitação integral
  payment_method     text check (payment_method in ('pix','cash','transfer','card','boleto','other')),
  installment_group  uuid,
  installment_no     integer,
  installment_count  integer,
  canceled_at        timestamptz,
  cancel_reason      text,
  created_by         uuid not null references users(id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, project_id) references projects (organization_id, id),
  foreign key (organization_id, project_id, stage_id)
    references project_stages (organization_id, project_id, id),
  foreign key (organization_id, client_id) references clients (organization_id, id),
  check (stage_id is null or project_id is not null),
  check (paid_on is null or canceled_at is null),
  check (canceled_at is null or cancel_reason is not null),
  check ((category = 'contract') <= (direction = 'receivable')),
  check (num_nonnulls(installment_group, installment_no, installment_count) in (0, 3)),
  check (installment_no is null or installment_no between 1 and installment_count)
);
create index finance_due_idx on finance_entries (organization_id, direction, due_on)
  where paid_on is null and canceled_at is null;
create index finance_project_idx on finance_entries (organization_id, project_id, direction)
  where canceled_at is null;
create index finance_paid_idx on finance_entries (organization_id, paid_on)
  where paid_on is not null;
create index finance_stage_idx on finance_entries (organization_id, stage_id);
create index finance_group_idx on finance_entries (organization_id, installment_group);

create table workers (                           -- profissional; pode não ter login
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id),
  name             text not null check (length(trim(name)) between 2 and 160),
  trade            text,                         -- pedreiro, eletricista...
  phone            text,
  daily_rate       numeric(14,2) not null check (daily_rate >= 0),
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, id)
);

create table work_logs (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references organizations(id),
  worker_id         uuid not null,
  project_id        uuid not null,
  stage_id          uuid,
  work_date         date not null,
  day_fraction      numeric(3,2) not null check (day_fraction in (0.5, 1, 1.5)),
  rate_snapshot     numeric(14,2) not null check (rate_snapshot >= 0),
  amount            numeric(14,2) not null
                    generated always as (round(day_fraction * rate_snapshot, 2)) stored,
  finance_entry_id  uuid,                        -- preenchido no fechamento; ver nota abaixo
  created_by        uuid not null references users(id),
  created_at        timestamptz not null default now(),
  unique (organization_id, id),
  unique nulls not distinct (organization_id, worker_id, project_id, work_date, stage_id),  -- RN-20
  foreign key (organization_id, worker_id) references workers (organization_id, id),
  foreign key (organization_id, project_id) references projects (organization_id, id),
  foreign key (organization_id, project_id, stage_id)
    references project_stages (organization_id, project_id, id),
  foreign key (organization_id, finance_entry_id) references finance_entries (organization_id, id)
);
create index work_logs_project_idx on work_logs (organization_id, project_id, work_date);
create index work_logs_open_idx on work_logs (organization_id, work_date)
  where finance_entry_id is null;
create index work_logs_entry_idx on work_logs (organization_id, finance_entry_id);

create table audit_log (
  id               bigint generated always as identity primary key,
  organization_id  uuid not null references organizations(id),
  actor_user_id    uuid references users(id),    -- nulo quando a ação veio do link público
  action           text not null,                -- budget.approved, entry.canceled...
  entity_type      text not null,
  entity_id        uuid not null,
  details          jsonb not null default '{}',  -- sem senha, token ou documento
  created_at       timestamptz not null default now()
);
create index audit_entity_idx on audit_log (organization_id, entity_type, entity_id);
```

**Diária em aberto** é a que não tem `finance_entry_id` ou aponta para um lançamento cancelado. A situação é derivada, e um novo fechamento apenas troca a referência. Assim, `finance` cancela sem precisar conhecer `workforce`, o que evita dependência circular entre os módulos.

### Fotos, alterações, equipe e portal

```sql
create table project_photos (                    -- o arquivo fica no armazenamento, não no banco
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references organizations(id),
  project_id         uuid not null,
  stage_id           uuid,
  storage_key        text not null unique,
  caption            text,
  taken_on           date not null,
  visible_to_client  boolean not null default false,
  size_bytes         integer not null check (size_bytes between 1 and 2097152),
  created_by         uuid not null references users(id),
  created_at         timestamptz not null default now(),
  foreign key (organization_id, project_id) references projects (organization_id, id),
  foreign key (organization_id, project_id, stage_id)
    references project_stages (organization_id, project_id, id)
);
create index project_photos_idx on project_photos (organization_id, project_id, taken_on);

create table change_requests (                   -- alterações pedidas pelo cliente
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id),
  project_id       uuid not null,
  description      text not null check (length(trim(description)) between 2 and 2000),
  requested_on     date not null,
  status           text not null default 'open' check (status in ('open','declined','done')),
  created_by       uuid not null references users(id),
  created_at       timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, project_id, id),
  foreign key (organization_id, project_id) references projects (organization_id, id)
);

-- O aditivo aponta para o pedido; assim `projects` não precisa conhecer `budgets`.
alter table budgets add column change_request_id uuid,
  add foreign key (organization_id, project_id, change_request_id)
    references change_requests (organization_id, project_id, id),   -- pedido da mesma obra
  add check (change_request_id is null or is_addendum);

create table project_workers (                   -- atribuição; não dá acesso ao sistema
  organization_id  uuid not null references organizations(id),
  project_id       uuid not null,
  worker_id        uuid not null,
  role_note        text,
  starts_on        date,
  ends_on          date,
  primary key (project_id, worker_id),
  foreign key (organization_id, project_id) references projects (organization_id, id),
  foreign key (organization_id, worker_id) references workers (organization_id, id),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

-- Profissional que também usa o sistema (opcional). A tela de atribuição usa isto
-- para oferecer o acesso de campo junto.
alter table workers add column membership_id uuid,
  add unique (organization_id, membership_id),
  add foreign key (organization_id, membership_id) references memberships (organization_id, id);

create table service_types (                     -- o que se mede: "assentamento de piso, m2"
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id),
  name             text not null check (length(trim(name)) between 2 and 120),
  unit             text not null,
  archived_at      timestamptz,
  unique (organization_id, id)
);
create unique index service_types_name_uq on service_types (organization_id, lower(name), unit);

alter table work_logs add unique (organization_id, project_id, work_date, id);

create table activities (                        -- várias por dia e obra (RN-39)
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id),
  project_id       uuid not null,
  work_date        date not null,
  stage_id         uuid,
  service_type_id  uuid,
  description      text not null check (length(trim(description)) between 2 and 500),
  quantity         numeric(14,4) check (quantity > 0),
  created_by       uuid not null references users(id),
  created_at       timestamptz not null default now(),
  unique (organization_id, project_id, work_date, id),
  foreign key (organization_id, project_id) references projects (organization_id, id),
  foreign key (organization_id, project_id, stage_id)
    references project_stages (organization_id, project_id, id),
  foreign key (organization_id, service_type_id) references service_types (organization_id, id),
  check (quantity is null or service_type_id is not null)   -- a unidade vem do serviço
);

create table activity_workers (                  -- quem participou; mesma obra e data
  organization_id  uuid not null references organizations(id),
  project_id       uuid not null,
  work_date        date not null,
  activity_id      uuid not null,
  work_log_id      uuid not null,
  primary key (activity_id, work_log_id),
  foreign key (organization_id, project_id, work_date, activity_id)
    references activities (organization_id, project_id, work_date, id) on delete cascade,
  foreign key (organization_id, project_id, work_date, work_log_id)
    references work_logs (organization_id, project_id, work_date, id) on delete cascade
);

alter table projects add column portal_nonce bytea, add column portal_token_hash bytea unique;

create table portal_codes (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id),
  project_id       uuid not null,
  code_hash        bytea not null,               -- HMAC do código
  attempts         integer not null default 0 check (attempts between 0 and 5),
  expires_at       timestamptz not null,
  used_at          timestamptz,
  foreign key (organization_id, project_id) references projects (organization_id, id)
);
-- Um código ativo por obra. Pedir outro apaga o anterior.
create unique index portal_codes_active_uq on portal_codes (project_id) where used_at is null;

create table portal_sessions (
  token_hash       bytea primary key,
  organization_id  uuid not null references organizations(id),
  project_id       uuid not null,
  expires_at       timestamptz not null,
  foreign key (organization_id, project_id) references projects (organization_id, id)
);
```

Revogar o portal troca o nonce e apaga as sessões da obra.

### Limites de tamanho (SEC-21)

A API valida primeiro e responde apontando o campo. Estas restrições são a segunda barreira. Cada uma entra na migração da sua tabela.

```sql
alter table organizations add check (length(document) <= 20),
  add check (length(phone) <= 30),
  add check (length(email) <= 254);
alter table users add check (length(email) <= 254),
  add check (length(name) <= 160);
alter table invitations add check (length(email) <= 254);
alter table clients add check (length(document) <= 20),
  add check (length(email) <= 254),
  add check (length(phone) <= 30),
  add check (length(address) <= 300),
  add check (length(notes) <= 2000);
alter table projects add check (length(address) <= 300);
alter table budgets add check (length(terms) <= 5000),
  add check (length(decided_by_name) <= 160),
  add check (length(decision_note) <= 1000);
alter table budget_stages add check (length(name) <= 160);
alter table budget_items add check (length(description) <= 300),
  add check (length(unit) <= 10);
alter table project_stages add check (length(name) <= 160);
alter table finance_entries add check (length(counterparty) <= 160),
  add check (length(cancel_reason) <= 500);
alter table workers add check (length(trade) <= 60),
  add check (length(phone) <= 30);
alter table project_photos add check (length(caption) <= 300);
alter table project_workers add check (length(role_note) <= 200);
alter table service_types add check (length(unit) <= 10);
```

## 9. Isolamento

```sql
do $$
declare t text;
begin
  foreach t in array array[
    'invitations','org_counters','clients','projects','project_members','budgets',
    'budget_stages','budget_items','project_stages','finance_entries','workers',
    'work_logs','audit_log','project_photos','change_requests',
    'project_workers','portal_codes','portal_sessions',
    'service_types','activities','activity_workers'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant_isolation on %I
      using (organization_id = current_org_id())
      with check (organization_id = current_org_id())', t);
  end loop;
end $$;

-- A pessoa enxerga as próprias participações para escolher a empresa ativa.
alter table memberships enable row level security;
create policy membership_read on memberships for select
  using (organization_id = current_org_id() or user_id = current_user_id());
create policy membership_insert on memberships for insert
  with check (organization_id = current_org_id());
create policy membership_update on memberships for update
  using (organization_id = current_org_id()) with check (organization_id = current_org_id());

alter table organizations enable row level security;
create policy organization_read on organizations for select
  using (id = current_org_id() or exists (
    select 1 from memberships m
    where m.organization_id = organizations.id
      and m.user_id = current_user_id() and m.disabled_at is null));
create policy organization_insert on organizations for insert
  with check (id = current_org_id());
create policy organization_update on organizations for update
  using (id = current_org_id()) with check (id = current_org_id());

-- Links externos chegam sem empresa. Estas funções só traduzem token em identificadores.
create function resolve_budget_token(p_hash bytea)
  returns table (organization_id uuid, budget_id uuid)
  language sql stable security definer set search_path = pg_catalog, public
  as $$ select b.organization_id, b.id from public.budgets b where b.share_token_hash = p_hash $$;

create function resolve_invitation_token(p_hash bytea)
  returns table (organization_id uuid, invitation_id uuid)
  language sql stable security definer set search_path = pg_catalog, public
  as $$ select i.organization_id, i.id from public.invitations i
        where i.token_hash = p_hash and i.accepted_at is null
          and i.revoked_at is null and i.expires_at > now() $$;

revoke all on function resolve_budget_token(bytea), resolve_invitation_token(bytea) from public;
grant execute on function resolve_budget_token(bytea), resolve_invitation_token(bytea) to obraflux_app;

create function resolve_portal_token(p_hash bytea)
  returns table (organization_id uuid, project_id uuid)
  language sql stable security definer set search_path = pg_catalog, public
  as $$ select p.organization_id, p.id from public.projects p where p.portal_token_hash = p_hash $$;

revoke all on function resolve_portal_token(bytea) from public;
grant execute on function resolve_portal_token(bytea) to obraflux_app;

-- Privilégio mínimo: DELETE só onde a regra de negócio permite apagar.
grant select, insert, update on all tables in schema public to obraflux_app;
grant delete on sessions, user_tokens, auth_throttle, project_members, budgets,
  budget_stages, budget_items, project_stages, work_logs, project_photos,
  project_workers, portal_codes, portal_sessions, activities, activity_workers
  to obraflux_app;
revoke update on audit_log from obraflux_app;
```

`users`, `sessions`, `user_tokens` e `auth_throttle` são globais porque a mesma pessoa pode participar de várias empresas e o login acontece antes de existir empresa ativa. Só o módulo `identity` acessa essas tabelas, e listar pessoas de uma empresa sempre parte de `memberships`.

RLS isola **empresas**. Papéis dentro da mesma empresa (por exemplo, `field` não ver valores) são responsabilidade da aplicação, conforme [SECURITY.md](SECURITY.md).

## 10. O que o banco garante e o que a aplicação garante

| Regra | Onde |
|---|---|
| Isolamento entre empresas; referência cruzada impossível | Banco |
| Tamanho máximo dos textos | Aplicação e banco |
| Tipo, faixa, máximo de itens e de valores | Aplicação |
| Uma revisão aberta e uma aprovada por número de orçamento | Banco |
| Etapa pertence à mesma obra do lançamento | Banco |
| Uma diária por profissional, obra, dia e etapa | Banco |
| Soma das diárias da pessoa na obra e no dia até 1,5 | Aplicação, com a obra travada |
| Previsto da etapa nunca negativo após supressão | Banco |
| Etapa alvo da supressão é da mesma obra; contratado não fica negativo | Aplicação |
| Aditivo não é aceito em obra concluída ou cancelada; transições da obra (RN-43) | Aplicação, com a obra travada |
| Aditivo com o mesmo cliente e pedido da mesma obra | Banco |
| Participante da atividade tem diária na mesma obra e data | Banco |
| Um código de portal ativo por obra | Banco |
| Auditoria sem alteração nem exclusão | Banco (permissões) |
| Conteúdo do orçamento enviado é imutável (só mudam o vínculo com a obra e os campos de envio e de parcelas); transições de situação | Aplicação, com teste por transição |
| Totais do orçamento | Aplicação calcula; o valor enviado pelo navegador é ignorado |
| Diária fechada não pode ser editada | Aplicação |

## 11. Migrações

- Uma migração por mudança lógica, revisada à mão: o autogenerate do Alembic não detecta políticas de RLS, funções nem permissões.
- Toda tabela nova com `organization_id` precisa de política e `GRANT` na mesma migração. Um teste lê o catálogo do PostgreSQL e falha se faltar (SEC-02).
- Mudança destrutiva em duas etapas: primeiro o código para de usar, depois a coluna é removida.
- Seeds de demonstração nunca rodam em produção.
