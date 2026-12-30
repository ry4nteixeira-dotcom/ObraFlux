"""Registro das ações sensíveis, na mesma transação da ação (SEC-17)."""

from uuid import UUID

from sqlalchemy.orm import Session

from app.modules.audit.models import AuditEntry


def record(
    db: Session,
    organization_id: UUID,
    actor_user_id: UUID | None,
    action: str,
    entity_type: str,
    entity_id: UUID,
    details: dict[str, str] | None = None,
) -> None:
    """`details` nunca leva senha, token, documento ou e-mail."""
    db.add(
        AuditEntry(
            organization_id=organization_id,
            actor_user_id=actor_user_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            details=details or {},
        )
    )
