from __future__ import annotations

import asyncio
from datetime import date
from typing import Any

from fastapi import HTTPException

from src.contracts.chat import ChatRequest, ChatResponse, SourceCitation
from src.integrations.supabase_rest import SupabaseRestClient
from src.llm.llm_client import agent_generate_with_sources
from src.retrieval.retriever import retrieve_sources
from src.routes.workflow import _load_business

LEGAL_TERMS = {
    "act", "law", "legal", "licence", "license", "registration", "compliance",
    "penalty", "notice", "statute", "rule", "regulation", "filing", "mca",
    "fssai", "labour", "employee", "contract", "incorporate", "company registration",
    "procedure", "permission", "approval", "eligibility", "exemption", "statutory",
    "rera", "rbi", "sebi", "epfo", "esic",
}
TAX_TERMS = {
    "tax", "gst", "gstr", "income tax", "tds", "return", "deduction", "rate",
    "threshold", "turnover", "invoice", "cbic", "itr",
}


def classify_mode(query: str, has_documents: bool = False) -> str:
    return "user_document_analysis" if has_documents else "general_business_guidance"


def _business_context_text(business: dict[str, Any] | None) -> str:
    """Create a bounded, user-visible business profile context for Gemini."""
    if not business:
        return ""
    metadata = business.get("metadata") or {}
    fields = [
        ("Business name", business.get("legal_name")),
        ("Entity type", business.get("entity_type")),
        ("Industry", business.get("industry")),
        ("Primary state or jurisdiction", business.get("state_code")),
        ("Operating status", business.get("status")),
        ("Description", metadata.get("description")),
    ]
    lines = [f"{label}: {value}" for label, value in fields if value not in (None, "", [], {})]
    return "\n".join(lines)[:6000]


def _document_citations(sources) -> list[SourceCitation]:
    return [
        SourceCitation(
            evidence_id=f"document:{index}",
            source_kind="user_document",
            document_id=source.document_id,
            file_name=(source.file_name or "Uploaded document")[:255],
            page_number=source.page_number,
            snippet=" ".join(source.content.split())[:1200],
            score=source.score,
        )
        for index, source in enumerate(sources, 1)
        if source.document_id
    ]


async def build_chat_response(
    req: ChatRequest,
    user_id: str,
    access_token: str,
    request_id: str | None = None,
) -> ChatResponse:
    as_of = req.as_of or date.today()
    client = SupabaseRestClient(access_token)
    business = None
    selected_business_id = req.business_id if req.use_business_context else None
    if req.use_business_context and selected_business_id:
        business = await _load_business(client, selected_business_id)

    business_context_text = _business_context_text(business) if business else ""
    allowed_documents = None
    # Check current RLS-backed inventory before retrieval: no soft-deleted,
    # unindexed, other-owner, or other-workspace documents may support an answer.
    if req.use_document_context and req.document_ids is not None:
        if not req.document_ids:
            raise HTTPException(status_code=422, detail="Choose an indexed document for this question.")
        rows = await client.request(
            "GET",
            "documents",
            params={
                "select": "id,business_id,status",
                "id": f"in.({','.join(req.document_ids)})",
                "owner_id": f"eq.{user_id}",
                "status": "eq.indexed",
            },
        )
        allowed_documents = [
            row["id"] for row in rows
            if row.get("status") == "indexed" and row.get("business_id") == req.business_id
        ]
        if set(allowed_documents) != set(req.document_ids):
            raise HTTPException(status_code=404, detail="A selected document is unavailable in this workspace. Refresh the source list.")

    retrieval_scope = req.business_id if allowed_documents is not None else selected_business_id
    sources = (
        await asyncio.to_thread(retrieve_sources, req.query, user_id, retrieval_scope, document_ids=allowed_documents)
        if req.use_document_context and allowed_documents is not None
        else await asyncio.to_thread(retrieve_sources, req.query, user_id, selected_business_id)
        if req.use_document_context
        else []
    )
    if allowed_documents is not None:
        sources = [source for source in sources if source.document_id in allowed_documents]
    elif sources:
        # Legacy clients may request account-wide retrieval without document_ids.
        ids = sorted({source.document_id for source in sources if source.document_id})
        inventory = await client.request(
            "GET",
            "documents",
            params={"select": "id,status,business_id", "id": f"in.({','.join(ids)})", "owner_id": f"eq.{user_id}", "status": "eq.indexed"},
        )
        live_ids = {
            row["id"] for row in inventory
            if row.get("status") == "indexed" and (not selected_business_id or row.get("business_id") == selected_business_id)
        }
        sources = [source for source in sources if source.document_id in live_ids]

    if req.analysis_goal and not sources:
        return ChatResponse(
            answer="I could not find a supporting passage in the selected documents. Try a more specific question or a text-based PDF.",
            answer_mode="user_document_analysis",
            evidence_status="cannot_verify",
            grounding="insufficient",
            missing_inputs=["Relevant text in the selected documents"],
            effective_date=as_of,
            request_id=request_id,
        )

    normalized = req.query.casefold()
    agent_type = (
        "Tax Agent" if any(term in normalized for term in TAX_TERMS)
        else "Legal Agent" if any(term in normalized for term in LEGAL_TERMS)
        else "General Agent"
    )

    result = await asyncio.to_thread(
        agent_generate_with_sources,
        req.query,
        agent_type,
        user_id=user_id,
        business_id=selected_business_id,
        history=req.history,
        sources=sources,
        business_context_text=business_context_text,
        **({"analysis_goal": req.analysis_goal} if req.analysis_goal else {}),
    )
    missing = list(result.missing_inputs)

    document_citations = _document_citations(sources)
    context_used: list[str] = []
    assumptions: list[str] = []
    if business:
        context_used.append("business")
        assumptions.append("The selected business profile was used as user-provided context, not as official legal authority.")
    if sources:
        context_used.append("documents")
        assumptions.append("Selected uploaded documents are private reference material and do not establish current law.")
    elif req.use_document_context:
        assumptions.append("No relevant uploaded document was found, so this answer was generated independently.")
    if not context_used:
        assumptions.append("Answered independently without business or uploaded-document context.")

    if sources:
        return ChatResponse(
            suggested_actions=result.suggested_actions,
            answer=result.answer,
            answer_mode="user_document_analysis",
            evidence_status="cannot_verify" if result.grounding == "insufficient" else "partially_supported",
            citations=document_citations,
            context_used=context_used,
            assumptions=assumptions,
            missing_inputs=missing,
            effective_date=as_of,
            agent_type=agent_type,
            grounding=result.grounding,
            request_id=request_id,
        )

    return ChatResponse(
        answer=result.answer,
        answer_mode="general_business_guidance",
        evidence_status="general_guidance",
        citations=[],
        context_used=context_used,
        assumptions=assumptions,
        missing_inputs=missing,
        effective_date=as_of,
        agent_type=agent_type,
        grounding=result.grounding,
        request_id=request_id,
    )
