import asyncio
from collections.abc import Awaitable, Callable

import httpx
import pytest

from scripts.measure_latency import percentile, run

Handler = Callable[[httpx.Request], Awaitable[httpx.Response]]


class Server:
    """Um servidor de mentira que conta quantos pedidos estão abertos ao mesmo tempo."""

    def __init__(self, status: dict[str, int] | None = None) -> None:
        self.status = status or {}
        self.requests: list[str] = []
        self.open = self.peak = 0

    async def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request.url.path)
        self.open += 1
        self.peak = max(self.peak, self.open)
        await asyncio.sleep(0.005)
        self.open -= 1
        return httpx.Response(
            self.status.get(request.url.path, 200), json={"client": "203.0.113.9"}
        )


def measure(handler: Handler, rounds: int = 3) -> int:
    return run("https://obraflux.example", rounds, transport=httpx.MockTransport(handler))


def test_sends_ten_at_a_time_to_both_routes_after_warming_up(
    capsys: pytest.CaptureFixture[str],
) -> None:
    server = Server()

    assert measure(server) == 0

    assert server.peak == 10
    assert server.requests.count("/api/v1/health") == 31  # 1 para aquecer e 3 rodadas de 10
    assert server.requests.count("/api/v1/diag") == 31
    report = capsys.readouterr().out
    for piece in ("p50", "p95", "máximo", "primeira", "200×30"):
        assert piece in report
    assert "203.0.113.9" not in report  # a resposta traz o IP; não vai para o relatório


def test_says_that_the_measurement_route_is_off(capsys: pytest.CaptureFixture[str]) -> None:
    assert measure(Server({"/api/v1/diag": 404})) == 1

    assert "DIAG_ENABLED" in capsys.readouterr().out


def test_counts_network_failures_instead_of_stopping(capsys: pytest.CaptureFixture[str]) -> None:
    async def refused(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("recusado", request=request)

    assert measure(refused, rounds=1) == 1

    assert "ConnectError×10" in capsys.readouterr().out


def test_points_out_when_p95_passes_the_target(capsys: pytest.CaptureFixture[str]) -> None:
    async def slow(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(0.45)
        return httpx.Response(200)

    assert measure(slow, rounds=1) == 0  # medir não reprova; só avisa

    assert "acima da meta de 400 ms" in capsys.readouterr().out


@pytest.mark.parametrize(
    ("values", "expected"), [([7.0], 7.0), (list(range(1, 21)), 19), (list(range(1, 101)), 95)]
)
def test_p95_is_the_value_that_95_percent_do_not_pass(values: list[float], expected: float) -> None:
    assert percentile(values, 95) == expected
