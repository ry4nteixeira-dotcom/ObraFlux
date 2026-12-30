"""Mede a API com o volume de RNF-02 e RNF-13: 200 obras e 20 mil lançamentos numa empresa.

Uso, na pasta backend, só com banco local:
    uv run --env-file ../.env python -m scripts.measure_volume

Liga uma API à parte, cria no banco local uma empresa fictícia chamada "Volume", enche com SQL e
mede 10 requisições por vez. A empresa fica no banco. Os números valem para a máquina em que rodou:
no servidor gratuito eles são maiores.
"""

import asyncio
import os
import subprocess
import sys
import time
from collections.abc import Awaitable, Callable
from uuid import uuid4

import httpx
import psycopg

from app.core.db import sqlalchemy_url
from scripts.measure_latency import CONCURRENCY, percentile
from scripts.setup_local_db import check_urls, libpq

PORT = 8003
BASE = f"http://127.0.0.1:{PORT}"
ROUNDS = 10
PASSWORD = "telhado azul de agosto"

# tudo da empresa :org, criado por :person
SEED = """
insert into clients (organization_id, name)
  select %(org)s, 'Cliente ' || n from generate_series(1, 300) n;
insert into projects (organization_id, number, client_id, name, status, base_contract_amount,
                      starts_on, due_on, completed_on)
  select %(org)s, n, (select id from clients where organization_id = %(org)s
                      order by id offset n limit 1),
         'Obra ' || n, case when n <= 160 then 'active' else 'completed' end, 50000 + n * 10,
         current_date - 90, current_date + (n %% 200) - 20,
         case when n > 160 then current_date - 5 end
  from generate_series(1, 200) n;
insert into project_stages (organization_id, project_id, position, name, planned_cost, progress,
                            progress_updated_at)
  select organization_id, id, s, 'Etapa ' || s, 8000, (number * 7 + s * 13) %% 101, now()
  from projects cross join generate_series(0, 4) s where organization_id = %(org)s;
insert into finance_entries (organization_id, direction, project_id, stage_id, category,
                             description, counterparty, amount, issued_on, due_on, paid_on,
                             payment_method, created_by)
  select s.organization_id, case when n %% 4 = 0 then 'receivable' else 'payable' end,
         s.project_id, s.id, case when n %% 4 = 0 then 'contract' else 'material' end,
         'Lançamento ' || n, 'Fornecedor ' || n, 100 + n, current_date - 60,
         current_date - 60 + n * 5, case when n < 12 then current_date - 60 + n * 5 end,
         case when n < 12 then 'pix' end, %(person)s
  from project_stages s cross join generate_series(1, 20) n where s.organization_id = %(org)s;
insert into workers (organization_id, name, daily_rate)
  select %(org)s, 'Profissional ' || n, 200 from generate_series(1, 60) n;
insert into work_logs (organization_id, worker_id, project_id, stage_id, work_date, day_fraction,
                       rate_snapshot, created_by)
  select w.organization_id, w.id, s.project_id, s.id, current_date - (p.number / 4)::int, 1, 200,
         %(person)s
  from workers w
  join projects p on p.organization_id = w.organization_id and p.number <= 40
  join project_stages s on s.project_id = p.id and s.position = 0
  where w.organization_id = %(org)s;
"""


def seed(url: str, email: str) -> str:
    """Enche a empresa e devolve uma obra dela. Confirma o e-mail direto no banco."""
    with psycopg.connect(url, autocommit=True) as db:
        person, org = db.execute(
            "update users set email_verified_at = now() where email = %s returning id, "
            "(select organization_id from memberships where user_id = users.id)",
            (email,),
        ).fetchone() or (None, None)
        for statement in SEED.split(";\n"):
            if statement.strip():
                db.execute(statement.encode(), {"org": org, "person": person})
        db.execute("analyze")
        entries, project = db.execute(
            "select (select count(*) from finance_entries where organization_id = %(org)s), "
            "(select id from projects where organization_id = %(org)s and number = 1)",
            {"org": org},
        ).fetchone() or (0, None)
        print(f"200 obras, {entries} lançamentos e 2400 diárias numa empresa só\n")
        return str(project)


async def measure(
    name: str,
    target_ms: float,
    send: Callable[[], Awaitable[httpx.Response]],
    rounds: int = ROUNDS,
    at_once: int = CONCURRENCY,
) -> bool:
    times: list[float] = []

    async def one() -> None:
        started = time.perf_counter()
        (await send()).raise_for_status()
        times.append((time.perf_counter() - started) * 1000)

    await one()
    times.clear()  # a primeira esquenta o cache do banco
    for _ in range(rounds):
        await asyncio.gather(*(one() for _ in range(at_once)))
    p95 = percentile(times, 95)
    note = "" if p95 <= target_ms else f"  acima da meta de {target_ms:.0f} ms"
    print(f"  {name:<34} p50 {percentile(times, 50):5.0f} ms   p95 {p95:5.0f} ms{note}")
    return p95 <= target_ms


async def run(url: str) -> bool:
    email = f"volume-{uuid4()}@exemplo.com"
    headers = {"Origin": BASE}
    async with httpx.AsyncClient(base_url=f"{BASE}/api/v1", headers=headers, timeout=30) as api:
        account = {"name": "Ana Souza", "email": email, "password": PASSWORD}
        signup = await api.post("/auth/signup", json=account | {"organization_name": "Volume"})
        signup.raise_for_status()
        project = seed(url, email)
        today = time.strftime("%Y-%m-%d")
        year = {"from": f"{today[:4]}-01-01", "to": f"{today[:4]}-12-31"}
        reads: list[tuple[str, str, dict[str, str]]] = [
            ("painel", "/dashboard", {}),
            ("lista de obras", "/projects", {}),
            ("uma obra", f"/projects/{project}", {}),
            ("resultado de uma obra", f"/projects/{project}/result", {}),
            ("contas em aberto", "/finance/entries", {"status": "open"}),
            ("busca nas contas", "/finance/entries", {"search": "fornecedor 7"}),
            ("fluxo de caixa do ano", "/finance/cash-flow", year),
            ("diárias", "/work-logs", {}),
            ("folha do dia", "/work-logs/day", {"project_id": project, "date": today}),
            ("clientes", "/clients", {}),
        ]
        print(f"RNF-02, {CONCURRENCY} por vez, meta de 400 ms no p95:")
        good = [
            await measure(name, 400, lambda p=path, q=query: api.get(p, params=q))  # type: ignore[misc]
            for name, path, query in reads
        ]
        print("\nRNF-13:")
        login = {"email": email, "password": PASSWORD}
        # quatro por vez: mais do que isso o próprio limite de tentativas recusa (SEC-06)
        send = lambda: api.post("/auth/login", json=login)  # noqa: E731
        good.append(await measure("entrar", 2000, send, 1, at_once=4))
        good.append(
            await measure(
                "planilha de lançamentos", 5000, lambda: api.get("/exports/finance.csv"), 1
            )
        )
        seen = (await api.post("/work-logs/closing/preview", json={"until": today})).json()
        closing = {
            "work_log_ids": [log for group in seen["groups"] for log in group["work_log_ids"]],
            "fingerprint": seen["fingerprint"],
            "due_on": today,
        }
        started = time.perf_counter()
        (await api.post("/work-logs/closing", json=closing)).raise_for_status()
        elapsed = (time.perf_counter() - started) * 1000
        print(f"  fechar {len(closing['work_log_ids'])} diárias {elapsed:24.0f} ms (meta de 2000)")
        return all(good) and elapsed < 2000


def main() -> None:
    owner_url = sqlalchemy_url(os.environ["MIGRATION_DATABASE_URL"])
    check_urls(sqlalchemy_url(os.environ["DATABASE_URL"]), owner_url)  # só banco local
    env = os.environ | {
        "APP_ENV": "test",
        "APP_ORIGIN": BASE,
        "CLIENT_IP_HOPS": "0",
        "THROTTLE_KEY": "chave-usada-so-nesta-medicao-local-de-volume",
    }
    command = ["uvicorn", "app.main:create_app", "--factory", "--port", str(PORT)]
    api = subprocess.Popen(  # noqa: S603
        [sys.executable, "-m", *command, "--no-server-header", "--log-level", "warning"],
        env=env,
        stdout=subprocess.DEVNULL,
    )
    try:
        for _ in range(100):
            try:
                httpx.get(f"{BASE}/api/v1/health", timeout=1)
                break
            except httpx.HTTPError:
                time.sleep(0.1)
        good = asyncio.run(run(libpq(owner_url)))
    finally:
        api.terminate()
        api.wait(timeout=10)
    sys.exit(0 if good else 1)


if __name__ == "__main__":
    main()
