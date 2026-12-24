import asyncio
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError
from main import app
from src.contracts.chat import ChatRequest, DocumentAnalysis
from src.integrations.supabase_rest import SupabaseRestClient, SupabaseRestError
from src.llm.llm_client import AgentGenerationResult, render_document_analysis
from src.retrieval.retriever import RetrievedSource
from src.trust import chat_engine
from tests.test_workflow import auth_headers

DOC = '90000000-0000-4000-8000-000000000001'
BUSINESS = '20000000-0000-4000-8000-000000000001'
MESSAGE = '70000000-0000-4000-8000-000000000001'
SOURCE = RetrievedSource('The client must confirm the approval contact before kickoff.', DOC, 'synthetic.pdf', 2, 1.0)


@pytest.mark.parametrize('kind', ['deleted', 'other_owner', 'other_business', 'unindexed', 'missing'])
def test_unavailable_explicit_documents_never_reach_generation(monkeypatch, kind):
    async def store(self, method, table, **kwargs):
        assert table == 'documents'
        if kind in {'missing', 'other_owner'}:
            return []
        return [{'id': DOC, 'status': 'deleted' if kind == 'deleted' else 'processing' if kind == 'unindexed' else 'indexed', 'business_id': BUSINESS if kind == 'other_business' else None}]
    monkeypatch.setattr(SupabaseRestClient, 'request', store)
    monkeypatch.setattr(chat_engine, 'agent_generate_with_sources', lambda *a, **k: pytest.fail('Unsafe generation'))
    with pytest.raises(HTTPException) as failure:
        asyncio.run(chat_engine.build_chat_response(ChatRequest(query='Summarize', use_document_context=True, document_ids=[DOC], analysis_goal='understand'), 'test-user-id', 'token'))
    assert failure.value.status_code == 404


def test_explicit_selection_filters_unselected_vector_results(monkeypatch):
    async def store(self, method, table, **kwargs):
        return [{'id': DOC, 'status': 'indexed', 'business_id': None}]
    monkeypatch.setattr(SupabaseRestClient, 'request', store)
    monkeypatch.setattr(chat_engine, 'retrieve_sources', lambda *a, **k: [RetrievedSource('secret', 'unselected', 'private.pdf', 1, 1.0)])
    monkeypatch.setattr(chat_engine, 'agent_generate_with_sources', lambda *a, **k: pytest.fail('Unsafe generation'))
    result = asyncio.run(chat_engine.build_chat_response(ChatRequest(query='Summarize', use_document_context=True, document_ids=[DOC], analysis_goal='understand'), 'test-user-id', 'token'))
    assert result.evidence_status == 'cannot_verify'
    assert not result.citations and not result.suggested_actions


def test_selected_document_and_action_refs_agree(monkeypatch):
    async def store(self, method, table, **kwargs):
        return [{'id': DOC, 'status': 'indexed', 'business_id': None}]
    monkeypatch.setattr(SupabaseRestClient, 'request', store)
    monkeypatch.setattr(chat_engine, 'retrieve_sources', lambda *a, **k: [SOURCE])
    draft = DocumentAnalysis(findings=[{'text': 'The approval contact needs confirmation.', 'source_number': 1, 'quote': 'confirm the approval contact'}], actions=[{'title': 'Confirm the approval contact', 'rationale': 'The brief needs this before kickoff.', 'source_number': 1, 'quote': 'confirm the approval contact'}])
    monkeypatch.setattr(chat_engine, 'agent_generate_with_sources', lambda *a, **k: render_document_analysis(draft, [SOURCE]))
    result = asyncio.run(chat_engine.build_chat_response(ChatRequest(query='Next steps', use_document_context=True, document_ids=[DOC], analysis_goal='next_steps'), 'test-user-id', 'token'))
    assert result.suggested_actions[0].citation_refs == [result.citations[0].evidence_id]
    assert result.citations[0].page_number == 2
    assert result.evidence_status == 'partially_supported'


def test_fabricated_reference_or_quote_is_withheld():
    draft = DocumentAnalysis(findings=[{'text': 'Invented', 'source_number': 2, 'quote': 'a nonexistent quote'}], actions=[{'title': 'Invented deadline', 'rationale': 'Invented', 'source_number': 1, 'quote': 'an absent source passage'}])
    result = render_document_analysis(draft, [SOURCE])
    assert not result.suggested_actions
    assert result.grounding == 'insufficient'
    assert result.missing_inputs
    assert 'Invented' not in result.answer


@pytest.mark.parametrize('values', [{'document_ids': []}, {'document_ids': ['invalid']}, {'document_ids': [DOC], 'use_document_context': False}])
def test_document_analysis_requires_valid_explicit_selection(values):
    with pytest.raises(ValidationError):
        ChatRequest.model_validate({'query': 'Summarize', 'use_document_context': True, 'analysis_goal': 'understand', **values})


def test_task_confirmation_is_idempotent_and_evidence_is_server_derived(monkeypatch):
    saved = []
    async def store(self, method, table, *, params=None, payload=None):
        if table == 'businesses': return [{'id': BUSINESS}]
        if table == 'tasks' and method == 'GET': return saved
        if table == 'messages': return [{'id': MESSAGE, 'trust_metadata': {'suggested_actions': [{'id': 'confirm', 'citation_refs': ['document:1']}], 'citations': [{'evidence_id': 'document:1', 'source_kind': 'user_document', 'document_id': DOC, 'page_number': 2, 'snippet': SOURCE.content}]}}]
        if table == 'documents': return [{'id': DOC, 'status': 'indexed', 'business_id': None}]
        if table == 'tasks' and method == 'POST':
            saved.append({'id': '50000000-0000-4000-8000-000000000001', **payload})
            return saved
        raise AssertionError(table)
    monkeypatch.setattr(SupabaseRestClient, 'request', store)
    client = TestClient(app)
    body = {'business_id': BUSINESS, 'title': 'My edited action', 'source_message_id': MESSAGE, 'source_action_id': 'confirm'}
    first = client.post('/api/workflow/tasks', headers=auth_headers(), json=body)
    second = client.post('/api/workflow/tasks', headers=auth_headers(), json={**body, 'title': 'Must not overwrite'})
    assert first.status_code == second.status_code == 201
    assert len(saved) == 1
    assert second.json()['title'] == 'My edited action'
    assert second.json()['already_exists']
    assert first.json()['evidence_refs'][0]['snippet'] == SOURCE.content


def test_task_save_failure_is_recoverable(monkeypatch):
    async def store(self, method, table, **kwargs):
        raise SupabaseRestError(503)
    monkeypatch.setattr(SupabaseRestClient, 'request', store)
    response = TestClient(app).post('/api/workflow/tasks', headers=auth_headers(), json={'business_id': BUSINESS, 'title': 'Retain my action'})
    assert response.status_code == 503


def test_pdf_noise_quote_matches_and_unique_wrong_source_repins():
    noisy_source = RetrievedSource(
        'Built an AI–powered “multi-agent” platform • Budget: ₹10,000.',
        DOC,
        'resume.pdf',
        1,
        1.0,
    )
    second_source = RetrievedSource(
        'B.Tech in Computer Science and Engineering at VIT Chennai.',
        DOC,
        'resume.pdf',
        1,
        0.95,
    )
    draft = DocumentAnalysis(
        findings=[
            {'text': 'Built an AI platform.', 'source_number': 1, 'quote': 'AI-powered "multi-agent" platform Budget'},
            {'text': 'B.Tech at VIT Chennai.', 'source_number': 1, 'quote': 'Computer Science and Engineering at VIT Chennai'},
        ],
        actions=[
            {'title': 'Confirm budget', 'rationale': 'Verify listed amount.', 'source_number': 2, 'quote': 'Budget: 10000'},
        ],
    )
    result = render_document_analysis(draft, [noisy_source, second_source])
    assert '[1]' in result.answer
    assert '[2]' in result.answer
    assert result.suggested_actions[0].citation_refs == ['document:1']
    assert not result.missing_inputs


def test_single_finding_renders_without_heading():
    draft = DocumentAnalysis(
        findings=[{'text': 'The name on the document is Northstar Studio.', 'source_number': 1, 'quote': 'confirm the approval contact'}],
        actions=[],
    )
    result = render_document_analysis(draft, [SOURCE])
    assert result.answer == 'The name on the document is Northstar Studio. [1]'
    assert '### Key findings' not in result.answer


def test_ambiguous_or_short_quote_fails_closed():
    dup_a = RetrievedSource('Confirm the approval contact before kickoff.', DOC, 'a.pdf', 1, 1.0)
    dup_b = RetrievedSource('Confirm the approval contact before kickoff.', DOC, 'b.pdf', 1, 0.9)
    draft = DocumentAnalysis(
        findings=[
            {'text': 'Ambiguous wrong source', 'source_number': 3, 'quote': 'Confirm the approval contact'},
            {'text': 'Too short', 'source_number': 1, 'quote': '-- ab --'},
        ],
        actions=[],
    )
    result = render_document_analysis(draft, [dup_a, dup_b])
    assert result.grounding == 'insufficient'
    assert result.missing_inputs


def test_gemini_api_version_preserves_system_instruction_support(monkeypatch):
    from src.llm import llm_client
    llm_client._get_model.cache_clear()
    llm_client._get_analysis_model.cache_clear()
    monkeypatch.setattr(llm_client, 'ChatGoogleGenerativeAI', lambda **kwargs: kwargs)
    try:
        assert llm_client._get_model()['api_version'] == 'v1beta'
        analysis_cfg = llm_client._get_analysis_model()
        assert analysis_cfg['api_version'] == 'v1beta'
        assert analysis_cfg['temperature'] == 0.0
    finally:
        llm_client._get_model.cache_clear()
        llm_client._get_analysis_model.cache_clear()
