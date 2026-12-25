"""Single-user authentication guard supporting local dev and Firebase ID tokens."""

from __future__ import annotations

from typing import Any, Literal

from fastapi import HTTPException, Request, status
from pydantic import BaseModel, ConfigDict

from careeros.config import AppConfig


class AuthenticatedUser(BaseModel):
    """Verified single-owner identity."""

    model_config = ConfigDict(extra="ignore")

    email: str
    auth_mode: Literal["local", "firebase"]
    verified: bool = True


def verify_firebase_bearer_token(id_token: str, config: AppConfig) -> dict[str, Any]:
    """Verify a Firebase ID token via firebase-admin or google-auth fallback."""
    try:
        import firebase_admin  # type: ignore[import-not-found]
        from firebase_admin import auth as firebase_auth  # type: ignore[import-not-found]

        if not firebase_admin._apps:
            options = (
                {"projectId": config.firebase_project_id}
                if config.firebase_project_id
                else None
            )
            firebase_admin.initialize_app(options=options)
        decoded: dict[str, Any] = firebase_auth.verify_id_token(id_token)
        return decoded
    except ImportError:
        try:
            from google.auth.transport import requests as google_requests  # type: ignore[import-not-found]
            from google.oauth2 import id_token as google_id_token  # type: ignore[import-not-found]

            audience = config.firebase_project_id or None
            decoded_google: dict[str, Any] = google_id_token.verify_firebase_token(
                id_token,
                google_requests.Request(),
                audience=audience,
            )
            return decoded_google
        except ImportError as exc:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Firebase auth backend requested, but firebase-admin / google-auth is not installed.",
            ) from exc


def get_current_user(request: Request) -> AuthenticatedUser:
    """Enforce single-owner access lock when AUTH_MODE=firebase; seamless in local mode."""
    config: AppConfig = request.app.state.config
    if config.auth_mode == "local":
        return AuthenticatedUser(
            email=config.allowed_owner_email,
            auth_mode="local",
            verified=True,
        )

    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = auth_header[len("Bearer ") :].strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Empty Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        claims = verify_firebase_bearer_token(token, config)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid Firebase ID token: {exc}",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    email = str(claims.get("email", "")).strip()
    email_verified = bool(claims.get("email_verified", False))
    if not email_verified or email.lower() != config.allowed_owner_email.strip().lower():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access restricted to the verified single workspace owner.",
        )

    return AuthenticatedUser(
        email=email,
        auth_mode="firebase",
        verified=True,
    )
