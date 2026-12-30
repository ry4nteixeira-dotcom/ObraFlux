-- Papel da aplicação (SEC-03, RNF-12). docs/DATABASE.md, seção 3.
-- Rodar como o papel dono, em cada banco. Pode ser repetido.
--
-- A senha entra no lugar do marcador da linha "alter role ... password":
--   psql:       psql -v app_password='senha' -f create_app_role.sql "<conexão do dono>"
--   Python:     scripts/setup_local_db.py
--   editor SQL: troque o marcador pela senha entre aspas simples, sem salvar o arquivo.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'obraflux_app') then
    create role obraflux_app login nosuperuser nocreatedb nocreaterole nobypassrls;
  end if;
end
$$;

alter role obraflux_app password :'app_password';

grant usage on schema public to obraflux_app;

-- Tempos máximos da aplicação. Não afetam o papel das migrações.
alter role obraflux_app set statement_timeout = '5s';
alter role obraflux_app set lock_timeout = '3s';
alter role obraflux_app set idle_in_transaction_session_timeout = '10s';
