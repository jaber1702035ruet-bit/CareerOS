"""External integration adapters with --dry-run fixture support."""

from __future__ import annotations

from careeros.adapters.gmail_adapter import GmailAdapter
from careeros.adapters.n8n_adapter import N8nAdapter, N8nDispatchTransportResult
from careeros.adapters.sheets_adapter import SheetRowRecord, SheetsAdapter

__all__ = [
    "GmailAdapter",
    "N8nAdapter",
    "N8nDispatchTransportResult",
    "SheetRowRecord",
    "SheetsAdapter",
]
