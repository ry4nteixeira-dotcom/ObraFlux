"""Logs em JSON, sem corpo, caminho cru, cookie ou token (SEC-11)."""

import json
import logging
import sys
import traceback
from datetime import UTC, datetime

logger = logging.getLogger("obraflux")


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        line = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "event": record.getMessage(),
        }
        line.update(getattr(record, "fields", {}))
        return json.dumps(line, ensure_ascii=False)


def configure_logging() -> None:
    if not logger.handlers:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(JsonFormatter())
        logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    # o log de acesso do Uvicorn grava o caminho cru, que pode conter token
    logging.getLogger("uvicorn.access").disabled = True


def log(event: str, level: int = logging.INFO, **fields: object) -> None:
    logger.log(level, event, extra={"fields": fields})


def log_error(request_id: str, error: BaseException) -> None:
    """Tipo e linhas do código. A mensagem fica de fora: pode ter dado pessoal."""
    frames = [
        f"{frame.filename}:{frame.lineno} {frame.name}"
        for frame in traceback.extract_tb(error.__traceback__)[-8:]
    ]
    log(
        "unhandled_error",
        logging.ERROR,
        request_id=request_id,
        error=type(error).__name__,
        frames=frames,
    )
