import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Clock3,
  FileText,
  HardDrive,
  MessageSquare,
  Plus,
  UploadCloud,
} from 'lucide-react';
import { formatConversationTitle } from '../lib/formatTitle';
import { useIsMobile } from '../lib/useIsMobile';
import WorkspaceSwitcher from './WorkspaceSwitcher';

function displayName(session, profile) {
  const metadata = session?.user?.user_metadata || {};
  const name = profile?.name?.trim() || metadata.full_name || metadata.name || session?.user?.email?.split('@')[0] || 'there';
  return name.trim().split(/\s+/)[0] || 'there';
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / (1024 ** index);
  return `${value >= 10 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
}

function formatDate(value) {
  if (!value) return 'Date unavailable';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Date unavailable';
  return parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function conversationPreview(conversation, isMobile = false) {
  const message = (conversation?.messages || []).find(item => item.role === 'ai')
    || (conversation?.messages || []).find(item => item.role === 'user');
  const raw = String(message?.content || 'No messages in this conversation.').replace(/[#*_`]/g, '').replace(/\s+/g, ' ').trim();
  if (isMobile && /error generating response|upload failed/i.test(raw)) {
    return 'Response failed — tap to retry';
  }
  return raw;
}

function documentStatus(document) {
  if (document.status === 'indexed') return { label: 'Indexed', className: 'is-success', icon: CheckCircle2 };
  if (document.status === 'failed') return { label: 'Needs attention', className: 'is-danger', icon: AlertCircle };
  return { label: document.processing_stage || 'Processing', className: 'is-pending', icon: Clock3 };
}

const WorkspaceDashboard = ({
  session,
  apiUrl,
  businesses = [],
  conversations = [],
  activeBusinessProfile,
  profile,
  onNavigate,
  onSelectConversation,
  onNewChat,
  onAnalyzeDocument,
  activeBusinessId,
  onSelectBusiness,
  onManageBusinesses,
}) => {
  const isMobile = useIsMobile();
  const [documents, setDocuments] = useState([]);
  const [documentsLoading, setDocumentsLoading] = useState(true);
  const [documentsError, setDocumentsError] = useState('');
  const [tasks, setTasks] = useState([]);
  const [tasksError, setTasksError] = useState('');
  useEffect(() => {
    if (!session?.access_token) { setTasks([]); return; }
    const controller = new AbortController();
    setTasks([]); setTasksError('');
    const query = activeBusinessId ? `?business_id=${encodeURIComponent(activeBusinessId)}` : '';
    fetch(`${apiUrl}/api/workflow/tasks${query}`, { headers: { Authorization: `Bearer ${session.access_token}` }, signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error('Actions unavailable'); const rows = await response.json(); if (!Array.isArray(rows)) throw new Error('Invalid actions'); setTasks(rows.filter(task => !['done', 'dismissed'].includes(task.status))); })
      .catch(error => { if (error.name !== 'AbortError') setTasksError('Your next actions could not be loaded. Open Action Plan to retry.'); });
    return () => controller.abort();
  }, [apiUrl, session?.access_token, activeBusinessId]);

  useEffect(() => {
    const controller = new AbortController();
    if (!session?.access_token) {
      setDocuments([]);
      setDocumentsLoading(false);
      return () => controller.abort();
    }

    setDocumentsLoading(true);
    setDocumentsError('');
    fetch(`${apiUrl}/api/documents`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
      signal: controller.signal,
    })
      .then(async response => {
        let data = [];
        try { data = await response.json(); } catch {}
        if (!response.ok) throw new Error(data.detail || 'Source inventory is unavailable.');
        if (!Array.isArray(data)) throw new Error('Source inventory returned an unexpected response.');
        setDocuments(data);
      })
      .catch(error => {
        if (error.name !== 'AbortError') {
          setDocumentsError(error.message || 'Source inventory is unavailable.');
          setDocuments([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setDocumentsLoading(false);
      });

    return () => controller.abort();
  }, [apiUrl, session?.access_token]);

  const indexedDocuments = documents.filter(document => document.status === 'indexed').length;
  const storageBytes = documents.reduce((total, document) => total + (Number(document.byte_size) || 0), 0);
  const recentDocuments = documents.slice(0, 4);
  const recentConversations = conversations.slice(0, isMobile ? 3 : 4);
  const activeBusinessLabel = activeBusinessProfile?.name || 'Personal workspace';

  const metrics = useMemo(() => [
    {
      label: 'Business workspaces',
      value: businesses.length,
      detail: businesses.length ? 'Profiles ready for context' : 'Create your first profile',
      icon: Building2,
      tone: 'accent',
    },
    {
      label: 'Conversations',
      value: conversations.length,
      detail: conversations.length ? 'Saved discussions' : 'Start your first question',
      icon: MessageSquare,
      tone: 'sage',
    },
    {
      label: 'Indexed sources',
      value: documentsLoading ? '—' : indexedDocuments,
      detail: documentsLoading ? 'Checking source library' : `${documents.length} total source${documents.length === 1 ? '' : 's'}`,
      icon: FileText,
      tone: 'ochre',
    },
    {
      label: 'Source storage',
      value: documentsLoading ? '—' : formatBytes(storageBytes),
      detail: documentsLoading ? 'Checking storage' : 'Owner-scoped document inventory',
      icon: HardDrive,
      tone: 'rose',
    },
  ], [businesses.length, conversations.length, documents.length, documentsLoading, indexedDocuments, storageBytes]);

  return (
    <div className="dashboard-page">
      <section className="dashboard-welcome" aria-labelledby="dashboard-title">
        <div className="dashboard-welcome-copy">
          <h1 id="dashboard-title">Welcome back, {displayName(session, profile)}.</h1>
          <div className="dashboard-context-line">
            <span className="dashboard-context-dot" aria-hidden="true" />
            <span>Current workspace: <strong>{activeBusinessLabel}</strong></span>
          </div>
          {isMobile && typeof onSelectBusiness === 'function' && (
            <WorkspaceSwitcher
              businesses={businesses}
              activeBusinessId={activeBusinessId}
              activeBusinessProfile={activeBusinessProfile}
              onSelectBusiness={onSelectBusiness}
              onManageBusinesses={onManageBusinesses}
              variant="inline"
            />
          )}
        </div>
        <div className="dashboard-welcome-actions">
          <button type="button" className="btn-primary" onClick={onNewChat}>
            <Plus size={16} aria-hidden="true" />
            New question
          </button>
          {isMobile ? (
            <button type="button" className="dashboard-upload-link-mobile" onClick={() => onNavigate('upload')}>
              <UploadCloud size={15} aria-hidden="true" />
              Upload a PDF <ArrowUpRight size={14} aria-hidden="true" />
            </button>
          ) : (
            <button type="button" className="btn-ghost" onClick={() => onNavigate('upload')}>
              <UploadCloud size={16} aria-hidden="true" />
              Add a source
            </button>
          )}
        </div>
      </section>

      <section className="dashboard-metric-grid dashboard-inventory-secondary" aria-label="Workspace metrics">
        {metrics.map(metric => {
          const Icon = metric.icon;
          return (
            <article className={`dashboard-metric-card tone-${metric.tone}`} key={metric.label}>
              <div className="dashboard-metric-topline">
                <span>{metric.label}</span>
                <span className="dashboard-metric-icon" aria-hidden="true"><Icon size={17} /></span>
              </div>
              <strong>{metric.value}</strong>
              <small>{metric.detail}</small>
            </article>
          );
        })}
      </section>

      <section className="dashboard-source-cta" aria-labelledby="dashboard-source-title">
        <div className="dashboard-source-icon" aria-hidden="true"><UploadCloud size={22} /></div>
        <div>
          <h2 id="dashboard-source-title">A document. A clearer answer. Your next step.</h2>
          <p>Select a PDF, inspect the evidence, and turn a useful finding into an action. No business profile needed to begin.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => onNavigate('upload')}>
          Upload PDF
          <ArrowUpRight size={15} aria-hidden="true" />
        </button>
      </section>

      {documentsError && (
        <div className="dashboard-inline-alert" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{documentsError} Other workspace activity is still available.</span>
          <button type="button" className="btn-ghost" onClick={() => onNavigate('upload')}>Open Source Library</button>
        </div>
      )}

      <section className="dashboard-activity-card dashboard-next-actions" aria-label="Next actions">
        <div className="dashboard-section-heading"><h2>Next actions</h2><button className="dashboard-text-action" type="button" onClick={() => onNavigate('workflow')}>Open Action Plan ↗</button></div>
        {tasksError && <p role="status">{tasksError}</p>}
        {tasks.length ? tasks.slice(0, 3).map(task => <button type="button" key={task.id} className="dashboard-conversation-row" onClick={() => onNavigate('workflow')}><CheckCircle2 size={17} /><span className="dashboard-row-copy"><strong>{task.title}</strong><span>{task.due_date ? `Your due date: ${formatDate(task.due_date)}` : 'No due date'} · {task.source_action_id ? 'Document evidence retained' : 'Your action item'}</span></span></button>) : <p className="section-helper">Confirm a suggested next step from a document analysis, or add one in Action Plan.</p>}
      </section>
      <div className="dashboard-activity-grid">
        <section className="dashboard-activity-card dashboard-sources-card-desktop" aria-labelledby="dashboard-sources-heading">
          <div className="dashboard-section-heading">
            <div>
              <h2 id="dashboard-sources-heading">Recent sources</h2>
            </div>
            <button type="button" className="dashboard-text-action" onClick={() => onNavigate('upload')}>View library <ArrowUpRight size={13} aria-hidden="true" /></button>
          </div>
          {documentsLoading ? (
            <div className="dashboard-list-state" role="status">Checking your source library…</div>
          ) : recentDocuments.length === 0 ? (
            <div className="dashboard-list-state dashboard-empty-inline">
              <FileText size={20} aria-hidden="true" />
              <strong>No sources yet</strong>
              <span>Upload a PDF to make answers more specific and verifiable.</span>
              <button type="button" className="btn-ghost" onClick={() => onNavigate('upload')}>Upload first PDF</button>
            </div>
          ) : (
            <div className="dashboard-source-list">
              {recentDocuments.map(document => {
                const status = documentStatus(document);
                const StatusIcon = status.icon;
                return (
                  <div className="dashboard-source-row" key={document.id}>
                    <span className="dashboard-row-icon" aria-hidden="true"><FileText size={16} /></span>
                    <div className="dashboard-row-copy">
                      <strong title={document.file_name}>{document.file_name}</strong>
                      <span>{formatDate(document.created_at)} · {formatBytes(Number(document.byte_size) || 0)}</span>
                    </div>
                    <span className={`dashboard-status ${status.className}`}><StatusIcon size={12} aria-hidden="true" /> {status.label}</span>
                    {document.status === 'indexed' && <button type="button" className="dashboard-text-action" onClick={() => onAnalyzeDocument?.(document)}>Analyze ↗</button>}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="dashboard-activity-card" aria-labelledby="dashboard-conversations-heading">
          <div className="dashboard-section-heading">
            <div>
              <h2 id="dashboard-conversations-heading">Recent conversations</h2>
            </div>
            <button type="button" className="dashboard-text-action" onClick={() => onNavigate('history')}>View history <ArrowUpRight size={13} aria-hidden="true" /></button>
          </div>
          {recentConversations.length === 0 ? (
            <div className="dashboard-list-state dashboard-empty-inline">
              <MessageSquare size={20} aria-hidden="true" />
              <strong>Your next answer starts here</strong>
              <span>Ask a question and your conversation will appear in this list.</span>
              <button type="button" className="btn-ghost" onClick={onNewChat}>Start a question</button>
            </div>
          ) : (
            <div className="dashboard-conversation-list">
              {recentConversations.map(conversation => (
                <button
                  type="button"
                  className="dashboard-conversation-row"
                  key={conversation.id}
                  onClick={() => onSelectConversation(conversation.id)}
                >
                  <span className="dashboard-row-icon dashboard-row-icon-chat" aria-hidden="true"><MessageSquare size={16} /></span>
                  <span className="dashboard-row-copy">
                    <strong>{formatConversationTitle(conversation.title)}</strong>
                    <span>{conversationPreview(conversation, isMobile)}</span>
                  </span>
                  <span className="dashboard-row-date">{conversation.date || 'Recently'}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
      {isMobile && (
        <p className="mobile-desktop-hint">
          For full workspace metrics and detailed management, use desktop.
        </p>
      )}
    </div>
  );
};

export default WorkspaceDashboard;
