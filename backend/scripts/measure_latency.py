"""Mede 10 requisições simultâneas a /api/v1/health e /api/v1/diag (RNF-02).

Uso, do seu computador, na pasta backend:
    uv run python -m scripts.measure_latency https://endereco-do-site [rodadas]

A /diag precisa de DIAG_ENABLED ligada no Render; desligue ao terminar (SEC-23).
As respostas não são impressas, porque trazem o seu IP.
"""

import asyncio
import math
import sys
import time
from collections import Counter

import httpx

CONCURRENCY = 10
TARGET_MS = 400  # RNF-02: p95 com o servidor aquecido
ROUTES = ("/api/v1/health", "/api/v1/diag")


def percentile(values: list[float], wanted: int) -> float:
    """O menor valor que `wanted`% das medidas não ultrapassam."""
    ordered = sorted(values)
    return ordered[math.ceil(len(ordered) * wanted / 100) - 1]


async def _timed(client: httpx.AsyncClient, route: str) -> tuple[float, str]:
    started = time.perf_counter()
    try:
        outcome = str((await client.get(route)).status_code)
    except httpx.HTTPError as error:
        outcome = type(error).__name__
    return (time.perf_counter() - started) * 1000, outcome


async def _measure(client: httpx.AsyncClient, route: str, rounds: int) -> bool:
    # a primeira chamada fica de fora das contas: pode pegar o servidor dormindo
    warmup, _ = await _timed(client, route)
    samples: list[tuple[float, str]] = []
    for _round in range(rounds):
        samples += await asyncio.gather(*(_timed(client, route) for _ in range(CONCURRENCY)))

    times = [elapsed for elapsed, _ in samples]
    outcomes = Counter(outcome for _, outcome in samples)
    p95 = percentile(times, 95)
    print(f"{route}  ({len(samples)} requisições, {CONCURRENCY} por vez)")
    print(f"  primeira (aquecimento): {warmup:.0f} ms")
    print(f"  p50 {percentile(times, 50):.0f} ms · p95 {p95:.0f} ms · máximo {max(times):.0f} ms")
    print(f"  respostas: {', '.join(f'{what}×{count}' for what, count in outcomes.items())}")
    if p95 > TARGET_MS:
        print(f"  p95 acima da meta de {TARGET_MS} ms (RNF-02)")
    if route.endswith("/diag") and outcomes.get("404"):
        print("  a rota está desligada: ligue DIAG_ENABLED no Render, meça e desligue em seguida")
    return set(outcomes) == {"200"}


async def _measure_all(
    base_url: str, rounds: int, transport: httpx.AsyncBaseTransport | None
) -> bool:
    # espera longa: a primeira resposta do serviço gratuito pode levar um minuto
    async with httpx.AsyncClient(base_url=base_url, timeout=120, transport=transport) as client:
        complete = [await _measure(client, route, rounds) for route in ROUTES]
    return all(complete)


def run(base_url: str, rounds: int, transport: httpx.AsyncBaseTransport | None = None) -> int:
    return 0 if asyncio.run(_measure_all(base_url, rounds, transport)) else 1


def main() -> None:
    arguments = sys.argv[1:]
    if not arguments or not arguments[0].startswith(("http://", "https://")):
        sys.exit("Uso: uv run python -m scripts.measure_latency https://endereco-do-site [rodadas]")
    rounds = int(arguments[1]) if len(arguments) > 1 else 3
    sys.exit(run(arguments[0], rounds))


if __name__ == "__main__":
    main()
