import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ClipboardCheck,
  Edit2,
  FileText,
  MessageSquare,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { captureEvent, captureException } from '../lib/observability';
import { useIsMobile } from '../lib/useIsMobile';

const TASK_STATUSES = [
  { value: 'todo', label: 'To do' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'done', label: 'Done' },
  { value: 'dismissed', label: 'Dismissed' },
];

const STATUS_FILTERS = [
  { value: 'active', label: 'Active' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'done', label: 'Done' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'all', label: 'All' },
];

const SOURCE_FILTERS = [
  { value: 'all', label: 'All sources' },
  { value: 'document', label: 'From documents' },
  { value: 'manual', label: 'Manual' },
];

const TABS = [
  { id: 'actions', label: 'Actions' },
  { id: 'reminders', label: 'Reminders' },
];

async function parseResponse(response) {
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok) {
    const error = new Error(data.detail || 'Action Plan data is unavailable.');
    error.status = response.status;
    throw error;
  }
  return data;
}

function todayIso() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isOpenStatus(status) {
  return status !== 'done' && status !== 'dismissed';
}

function isTaskOverdue(task) {
  return Boolean(task?.due_date && isOpenStatus(task.status) && task.due_date < todayIso());
}

function formatDate(value) {
  if (!value) return 'No due date';
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatDateTime(value) {
  if (!value) return 'No reminder time';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function truncateLabel(value, maxLength = 56) {
  const text = String(value || '').trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1).trimEnd()}…`;
}

const ActionPlan = ({
  session,
  apiUrl,
  businesses = [],
  activeBusinessId,
  onGoToBusinesses,
  onNavigate,
  onOpenConversation,
}) => {
  const [scopeBusinessId, setScopeBusinessId] = useState(activeBusinessId || '');
  const [activeTab, setActiveTab] = useState('actions');
  const [statusFilter, setStatusFilter] = useState('active');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [tasks, setTasks] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDueDate, setNewTaskDueDate] = useState('');
  const [newTaskRecurrence, setNewTaskRecurrence] = useState('');
  const [newTaskBusinessId, setNewTaskBusinessId] = useState(activeBusinessId || businesses[0]?.id || '');
  const [newReminderTitle, setNewReminderTitle] = useState('');
  const [newReminderAt, setNewReminderAt] = useState('');
  const [newReminderTaskId, setNewReminderTaskId] = useState('');
  const [newReminderBusinessId, setNewReminderBusinessId] = useState(activeBusinessId || businesses[0]?.id || '');
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [editDraft, setEditDraft] = useState({ title: '', due_date: '' });
  const [taskDetails, setTaskDetails] = useState({});
  const [taskNote, setTaskNote] = useState({});
  const isMobile = useIsMobile();
  const [mobileAddOpen, setMobileAddOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [mobileExpandedTaskId, setMobileExpandedTaskId] = useState(null);

  const headers = useMemo(() => ({
    Authorization: `Bearer ${session?.access_token || ''}`,
    'Content-Type': 'application/json',
  }), [session]);

  useEffect(() => {
    setScopeBusinessId(activeBusinessId || '');
  }, [activeBusinessId]);

  useEffect(() => {
    if (scopeBusinessId) {
      setNewTaskBusinessId(scopeBusinessId);
      setNewReminderBusinessId(scopeBusinessId);
      return;
    }
    setNewTaskBusinessId(current => (businesses.some(b => b.id === current) ? current : businesses[0]?.id || ''));
    setNewReminderBusinessId(current => (businesses.some(b => b.id === current) ? current : businesses[0]?.id || ''));
  }, [businesses, scopeBusinessId]);

  const businessNames = useMemo(
    () => new Map(businesses.map(business => [business.id, business.name || 'Unnamed business'])),
    [businesses],
  );

  const businessOptionLabels = useMemo(() => {
    const bases = businesses.map(business => [
      business.id,
      [business.name, business.type, business.state].filter(Boolean).join(' · ') || 'Unnamed business',
    ]);
    const totals = new Map();
    bases.forEach(([, base]) => totals.set(base, (totals.get(base) || 0) + 1));
    const occurrences = new Map();
    return new Map(bases.map(([businessId, base]) => {
      const occurrence = (occurrences.get(base) || 0) + 1;
      occurrences.set(base, occurrence);
      return [businessId, totals.get(base) > 1 ? `${base} · ${occurrence}` : base];
    }));
  }, [businesses]);

  const loadSequence = useRef(0);
  const loadWorkflow = useCallback(async () => {
    const sequence = ++loadSequence.current;
    if (!session?.access_token) return;
    setLoading(true);
    setError('');
    const query = scopeBusinessId ? `?business_id=${encodeURIComponent(scopeBusinessId)}` : '';
    const [tasksResult, remindersResult] = await Promise.allSettled([
      fetch(`${apiUrl}/api/workflow/tasks${query}`, { headers }).then(parseResponse),
      fetch(`${apiUrl}/api/workflow/reminders${query}`, { headers }).then(parseResponse),
    ]);
    if (sequence !== loadSequence.current) return;
    if (tasksResult.status === 'fulfilled' && Array.isArray(tasksResult.value)) {
      setTasks(tasksResult.value);
    } else {
      setTasks([]);
      setError('Actions could not be loaded. Refresh to retry.');
    }
    if (remindersResult.status === 'fulfilled' && Array.isArray(remindersResult.value)) {
      setReminders(remindersResult.value);
    } else {
      setReminders([]);
      if (tasksResult.status === 'fulfilled') {
        setError('Reminders could not be loaded. Refresh to retry.');
      }
    }
    setLoading(false);
  }, [apiUrl, headers, scopeBusinessId, session?.access_token]);

  useEffect(() => {
    loadWorkflow();
    return () => { loadSequence.current += 1; };
  }, [loadWorkflow]);

  const createTask = async (event) => {
    event.preventDefault();
    const targetBusinessId = scopeBusinessId || newTaskBusinessId;
    if (!targetBusinessId || !newTaskTitle.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch(`${apiUrl}/api/workflow/tasks`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          business_id: targetBusinessId,
          title: newTaskTitle.trim(),
          due_date: newTaskDueDate || null,
          recurrence_rule: newTaskRecurrence ? { frequency: newTaskRecurrence } : null,
        }),
      });
      const task = await parseResponse(response);
      // Invalidate any earlier in-flight list fetch so it cannot overwrite the new task.
      loadSequence.current += 1;
      setLoading(false);
      setTasks(current => [task, ...current.filter(item => item.id !== task.id)]);
      captureEvent('workflow_task_created');
      setNewTaskTitle('');
      setNewTaskDueDate('');
      setNewTaskRecurrence('');
      setMobileAddOpen(false);
    } catch (requestError) {
      setError(requestError.message || 'The action could not be created.');
    } finally {
      setSaving(false);
    }
  };

  const updateTask = async (taskId, changes) => {
    setError('');
    try {
      const response = await fetch(`${apiUrl}/api/workflow/tasks/${encodeURIComponent(taskId)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(changes),
      });
      const updatedTask = await parseResponse(response);
      setTasks(current => current.map(task => (task.id === taskId ? updatedTask : task)));
      captureEvent('workflow_task_updated', { status: changes.status || 'edit' });
      return updatedTask;
    } catch (requestError) {
      captureException(requestError, { source: 'workflow_task_update' });
      setError(requestError.message || 'The action could not be updated.');
      return null;
    }
  };

  const startEditing = (task) => {
    setEditingTaskId(task.id);
    setEditDraft({ title: task.title || '', due_date: task.due_date || '' });
  };

  const cancelEditing = () => {
    setEditingTaskId(null);
    setEditDraft({ title: '', due_date: '' });
  };

  const saveEdit = async (event, taskId) => {
    event.preventDefault();
    if (!editDraft.title.trim() || saving) return;
    setSaving(true);
    const updated = await updateTask(taskId, {
      title: editDraft.title.trim(),
      due_date: editDraft.due_date || null,
    });
    setSaving(false);
    if (updated) cancelEditing();
  };

  const deleteTask = async (taskId) => {
    if (pendingDeleteId !== taskId) {
      setPendingDeleteId(taskId);
      window.setTimeout(() => setPendingDeleteId(current => (current === taskId ? null : current)), 4000);
      return;
    }
    setError('');
    try {
      const response = await fetch(`${apiUrl}/api/workflow/tasks/${encodeURIComponent(taskId)}`, {
        method: 'DELETE',
        headers,
      });
      await parseResponse(response);
      setTasks(current => current.filter(task => task.id !== taskId));
      captureEvent('workflow_task_deleted');
    } catch (requestError) {
      captureException(requestError, { source: 'workflow_task_delete' });
      setError(requestError.message || 'The action could not be deleted.');
    } finally {
      setPendingDeleteId(null);
    }
  };

  const loadTaskDetails = async (taskId) => {
    if (taskDetails[taskId]?.open) {
      setTaskDetails(current => ({ ...current, [taskId]: { ...current[taskId], open: false } }));
      return;
    }
    try {
      const [evidence, history] = await Promise.all([
        fetch(`${apiUrl}/api/workflow/tasks/${encodeURIComponent(taskId)}/evidence`, { headers }).then(parseResponse),
        fetch(`${apiUrl}/api/workflow/tasks/${encodeURIComponent(taskId)}/history`, { headers }).then(parseResponse),
      ]);
      setTaskDetails(current => ({ ...current, [taskId]: { open: true, evidence, history } }));
    } catch (requestError) {
      setError(requestError.message || 'Action details are unavailable.');
    }
  };

  const addTaskNote = async (task) => {
    const note = taskNote[task.id]?.trim();
    if (!note) return;
    try {
      const created = await fetch(`${apiUrl}/api/workflow/tasks/${encodeURIComponent(task.id)}/evidence`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ business_id: task.business_id, evidence_type: 'note', title: 'Completion note', note }),
      }).then(parseResponse);
      setTaskDetails(current => ({
        ...current,
        [task.id]: {
          ...(current[task.id] || {}),
          open: true,
          evidence: [created, ...(current[task.id]?.evidence || [])],
          history: current[task.id]?.history || [],
        },
      }));
      setTaskNote(current => ({ ...current, [task.id]: '' }));
    } catch (requestError) {
      setError(requestError.message || 'Action note could not be saved.');
    }
  };

  const createReminder = async (event) => {
    event.preventDefault();
    const linkedTask = tasks.find(task => task.id === newReminderTaskId);
    const targetBusinessId = linkedTask?.business_id || scopeBusinessId || newReminderBusinessId;
    if (!targetBusinessId || !newReminderTitle.trim() || !newReminderAt || saving) return;
    setSaving(true);
    setError('');
    try {
      const remindAt = new Date(newReminderAt);
      const response = await fetch(`${apiUrl}/api/workflow/reminders`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          business_id: targetBusinessId,
          task_id: newReminderTaskId || null,
          title: newReminderTitle.trim(),
          remind_at: remindAt.toISOString(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
          alert_offsets_days: [30, 14, 7, 1],
        }),
      });
      const reminder = await parseResponse(response);
      setReminders(current => [...current, reminder].sort((a, b) => new Date(a.remind_at) - new Date(b.remind_at)));
      setNewReminderTitle('');
      setNewReminderAt('');
      setNewReminderTaskId('');
      setMobileAddOpen(false);
      captureEvent('workflow_reminder_created');
    } catch (requestError) {
      setError(requestError.message || 'The reminder could not be created.');
    } finally {
      setSaving(false);
    }
  };

  const updateReminder = async (reminderId, changes) => {
    setError('');
    try {
      const response = await fetch(`${apiUrl}/api/workflow/reminders/${encodeURIComponent(reminderId)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(changes),
      });
      const reminder = await parseResponse(response);
      setReminders(current => current.map(item => (item.id === reminderId ? reminder : item)));
    } catch (requestError) {
      setError(requestError.message || 'The reminder could not be updated.');
    }
  };

  useEffect(() => {
    if (!session || typeof Notification === 'undefined' || Notification.permission !== 'granted') return undefined;
    let cancelled = false;
    const deliverDue = async () => {
      try {
        const response = await fetch(`${apiUrl}/api/workflow/reminders/due`, { headers });
        const due = await parseResponse(response);
        for (const reminder of Array.isArray(due) ? due : []) {
          if (cancelled) return;
          try {
            new Notification('BizGuide reminder', {
              body: reminder.title,
              icon: '/brand/bizguide-ai-app-icon.svg',
              badge: '/brand/bizguide-ai-app-icon.svg',
            });
          } catch {}
          const delivered = await fetch(`${apiUrl}/api/workflow/reminders/${encodeURIComponent(reminder.id)}/delivered`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              delivered_at: new Date().toISOString(),
              alert_offset_days: reminder.alert_offset_days,
            }),
          });
          const updated = await parseResponse(delivered);
          setReminders(current => current.map(item => (item.id === reminder.id ? updated : item)));
        }
      } catch {
        // Opportunistic in-app delivery; reminder remains intact for the next poll.
      }
    };
    deliverDue();
    const interval = window.setInterval(deliverDue, 60_000);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, [apiUrl, headers, session]);

  const openCount = useMemo(() => tasks.filter(task => isOpenStatus(task.status)).length, [tasks]);
  const overdueCount = useMemo(() => tasks.filter(isTaskOverdue).length, [tasks]);
  const doneCount = useMemo(() => tasks.filter(task => task.status === 'done').length, [tasks]);
  const activeReminders = useMemo(
    () => reminders.filter(reminder => reminder.status !== 'dismissed'),
    [reminders],
  );
  const taskById = useMemo(() => new Map(tasks.map(task => [task.id, task])), [tasks]);

  const filteredTasks = useMemo(() => tasks.filter(task => {
    const matchesStatus = statusFilter === 'all'
      ? true
      : statusFilter === 'active'
        ? isOpenStatus(task.status)
        : statusFilter === 'overdue'
          ? isTaskOverdue(task)
          : task.status === statusFilter;
    const isDocumentTask = Boolean(task.source_action_id);
    const matchesSource = sourceFilter === 'all'
      ? true
      : sourceFilter === 'document'
        ? isDocumentTask
        : !isDocumentTask;
    return matchesStatus && matchesSource;
  }), [sourceFilter, statusFilter, tasks]);

  const linkableTasks = useMemo(
    () => tasks.filter(task => isOpenStatus(task.status)),
    [tasks],
  );

  const handleTabKeyDown = (event, index) => {
    let nextIndex = index;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = TABS.length - 1;
    else return;
    event.preventDefault();
    const nextTab = TABS[nextIndex];
    setActiveTab(nextTab.id);
    window.requestAnimationFrame(() => document.getElementById(`action-plan-tab-${nextTab.id}`)?.focus());
  };

  const isAllScope = !scopeBusinessId;
  const selectedBusinessFilter = scopeBusinessId && businesses.some(business => business.id === scopeBusinessId)
    ? scopeBusinessId
    : '';
  const activeFilterCount = (statusFilter !== 'active' ? 1 : 0) + (sourceFilter !== 'all' ? 1 : 0);
  const activeScopeName = scopeBusinessId ? (businessNames.get(scopeBusinessId) || 'Selected business') : 'All businesses';

  return (
    <div className="panel-container workflow-container">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Action Plan</h2>
          {isMobile ? (
            businesses.length > 0 && (
              <div className="mobile-action-scope-line">
                <span>Showing: <strong>{activeScopeName}</strong></span>
                {activeBusinessId && (
                  <button
                    type="button"
                    className="mobile-action-scope-toggle"
                    onClick={() => setScopeBusinessId(current => (current ? '' : activeBusinessId))}
                  >
                    {scopeBusinessId ? 'Show all' : 'Current only'}
                  </button>
                )}
              </div>
            )
          ) : (
            <p className="panel-subtitle">Manage confirmed next steps from your documents, track status, and set reminders.</p>
          )}
        </div>
        {!isMobile && (
          <div className="workflow-header-controls">
            {businesses.length > 0 && (
              <label className="workflow-business-field" htmlFor="workflow-business-select">
                <span>Business workspace</span>
                <select
                  id="workflow-business-select"
                  className="form-input workflow-business-select"
                  value={selectedBusinessFilter}
                  onChange={event => setScopeBusinessId(event.target.value)}
                  aria-label="Filter by business workspace"
                >
                  <option value="">All businesses</option>
                  {businesses.map(business => (
                    <option key={business.id} value={business.id}>
                      {businessOptionLabels.get(business.id)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button type="button" className="btn-ghost workflow-refresh" onClick={loadWorkflow} disabled={loading}>
              <RefreshCw size={16} className={loading ? 'spin' : ''} aria-hidden="true" /> Refresh
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="workflow-alert" role="alert">
          <AlertTriangle size={17} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {businesses.length === 0 ? (
        <div className="workflow-empty glass-panel">
          <div className="workflow-empty-icon"><ClipboardCheck size={28} aria-hidden="true" /></div>
          <h3>Start with a document or create a business</h3>
          <p>Analyze a PDF in Ask BizGuide to turn findings into saved actions. You can name a business when saving your first action, or create one now.</p>
          <div className="action-plan-empty-actions">
            <button type="button" className="btn-primary" onClick={() => onNavigate?.('upload')}>
              <UploadCloud size={16} aria-hidden="true" /> Upload a PDF
            </button>
            <button type="button" className="btn-ghost" onClick={() => onNavigate?.('chat')}>
              <MessageSquare size={16} aria-hidden="true" /> Ask BizGuide
            </button>
            <button type="button" className="btn-ghost" onClick={onGoToBusinesses}>
              <Building2 size={16} aria-hidden="true" /> Add a business
            </button>
          </div>
        </div>
      ) : isMobile ? (
        <>
          <div className="mobile-action-toolbar">
            <div className="action-plan-tabs" role="tablist" aria-label="Action Plan sections">
              {TABS.map((tab, index) => {
                const selected = activeTab === tab.id;
                const badgeCount = tab.id === 'actions' ? openCount : activeReminders.length;
                return (
                  <button
                    key={tab.id}
                    id={`action-plan-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`action-plan-panel-${tab.id}`}
                    tabIndex={selected ? 0 : -1}
                    className={`action-plan-tab ${selected ? 'active' : ''}`}
                    onClick={() => setActiveTab(tab.id)}
                    onKeyDown={event => handleTabKeyDown(event, index)}
                  >
                    <span>{tab.label}</span>
                    <span className="action-plan-tab-count">{loading ? '—' : badgeCount}</span>
                  </button>
                );
              })}
            </div>
            {activeTab === 'actions' && (
              <button
                type="button"
                className={`mobile-action-filter-btn ${activeFilterCount > 0 ? 'has-filters' : ''}`}
                aria-label={`Filters${activeFilterCount ? ` (${activeFilterCount} active)` : ''}`}
                onClick={() => setMobileFiltersOpen(true)}
              >
                <SlidersHorizontal size={16} aria-hidden="true" />
                {activeFilterCount > 0 && <span>{activeFilterCount}</span>}
              </button>
            )}
            <button
              type="button"
              className="mobile-action-add-btn"
              onClick={() => setMobileAddOpen(true)}
            >
              <Plus size={16} aria-hidden="true" /> Add
            </button>
          </div>

          {activeTab === 'actions' ? (
            <section
              id="action-plan-panel-actions"
              role="tabpanel"
              aria-labelledby="action-plan-tab-actions"
              className="workflow-section action-plan-panel"
            >
              {loading ? (
                <div className="workflow-task-empty" role="status">Loading your actions…</div>
              ) : tasks.length === 0 ? (
                <div className="workflow-empty glass-panel action-plan-empty-card">
                  <div className="workflow-empty-icon"><FileText size={24} aria-hidden="true" /></div>
                  <h3>No actions saved yet</h3>
                  <p>Tap Add to create a task, or analyze a PDF to confirm next steps.</p>
                  <button type="button" className="btn-primary" onClick={() => setMobileAddOpen(true)}>
                    <Plus size={16} aria-hidden="true" /> Add action
                  </button>
                </div>
              ) : filteredTasks.length === 0 ? (
                <div className="workflow-task-empty">
                  <CheckCircle2 size={18} aria-hidden="true" />
                  <span>No actions match your filters.</span>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => { setStatusFilter('all'); setSourceFilter('all'); }}
                  >
                    Show all
                  </button>
                </div>
              ) : (
                <div className="workflow-task-list">
                  {filteredTasks.map(task => {
                    const isDone = task.status === 'done';
                    const isEditing = editingTaskId === task.id;
                    const isExpanded = mobileExpandedTaskId === task.id || isEditing;
                    const overdue = isTaskOverdue(task);
                    const businessName = businessNames.get(task.business_id);
                    return (
                      <div className={`mobile-task-card ${overdue ? 'is-overdue' : ''}`} key={task.id}>
                        <div className="mobile-task-card-row">
                          <button
                            type="button"
                            className={`mobile-task-check ${isDone ? 'is-done' : ''}`}
                            aria-label={isDone ? `Mark "${task.title}" incomplete` : `Mark "${task.title}" done`}
                            aria-pressed={isDone}
                            onClick={() => updateTask(task.id, { status: isDone ? 'todo' : 'done' })}
                          >
                            {isDone ? <CheckCircle2 size={21} aria-hidden="true" /> : <Circle size={21} aria-hidden="true" />}
                          </button>
                          <button
                            type="button"
                            className={`mobile-task-summary ${isDone ? 'is-done' : ''}`}
                            aria-expanded={isExpanded}
                            onClick={() => setMobileExpandedTaskId(current => (current === task.id ? null : task.id))}
                          >
                            <strong>{task.title}</strong>
                            <small className={overdue ? 'is-overdue' : ''}>
                              {overdue ? 'Overdue · ' : ''}
                              {formatDate(task.due_date)}
                              {isAllScope && businessName ? ` · ${businessName}` : ''}
                            </small>
                          </button>
                          <button
                            type="button"
                            className="mobile-task-expand"
                            aria-label={isExpanded ? 'Hide task details' : 'Show task details'}
                            aria-expanded={isExpanded}
                            onClick={() => setMobileExpandedTaskId(current => (current === task.id ? null : task.id))}
                          >
                            {isExpanded ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
                          </button>
                        </div>

                        {isExpanded && (
                          <div className="mobile-task-details">
                            {isEditing ? (
                              <form className="mobile-sheet-form" onSubmit={event => saveEdit(event, task.id)}>
                                <label>
                                  Action title
                                  <input
                                    className="form-input"
                                    value={editDraft.title}
                                    onChange={event => setEditDraft(current => ({ ...current, title: event.target.value }))}
                                    maxLength={240}
                                    required
                                    disabled={saving}
                                  />
                                </label>
                                <label>
                                  Due date
                                  <input
                                    className="form-input"
                                    type="date"
                                    value={editDraft.due_date}
                                    onChange={event => setEditDraft(current => ({ ...current, due_date: event.target.value }))}
                                    disabled={saving}
                                  />
                                </label>
                                <div className="mobile-sheet-actions">
                                  <button type="button" className="btn-ghost" onClick={cancelEditing} disabled={saving}>Cancel</button>
                                  <button type="submit" className="btn-primary" disabled={saving || !editDraft.title.trim()}>Save</button>
                                </div>
                              </form>
                            ) : (
                              <>
                                {task.source_action_id && (
                                  <div className="task-origin">
                                    <span>From document · confirmed</span>
                                    {task.source_message_id && onOpenConversation && (
                                      <button
                                        type="button"
                                        className="btn-ghost"
                                        onClick={async () => {
                                          try {
                                            const { listConversations } = await import('../lib/corePersistence');
                                            const conversations = await listConversations();
                                            const conversation = conversations.find(item => item.messages.some(message => message.id === task.source_message_id));
                                            if (conversation) onOpenConversation(conversation.id);
                                            else setError('The original conversation is unavailable. Retained evidence is shown below.');
                                          } catch {
                                            setError('The original conversation could not be loaded.');
                                          }
                                        }}
                                      >
                                        Open original answer
                                      </button>
                                    )}
                                    {task.evidence_refs?.map((citation, index) => (
                                      <details key={citation.evidence_id || index}>
                                        <summary>
                                          Original evidence · {citation.file_name || 'Document'}
                                          {citation.page_number ? ` · page ${citation.page_number}` : ''}
                                        </summary>
                                        <p>{citation.snippet}</p>
                                      </details>
                                    ))}
                                  </div>
                                )}
                                <select
                                  className="form-input"
                                  aria-label={`Status for ${task.title}`}
                                  value={task.status}
                                  onChange={event => updateTask(task.id, { status: event.target.value })}
                                >
                                  {TASK_STATUSES.map(option => (
                                    <option key={option.value} value={option.value}>{option.label}</option>
                                  ))}
                                </select>
                                <div className="mobile-task-details-actions">
                                  <button type="button" className="btn-ghost" onClick={() => startEditing(task)}>
                                    <Edit2 size={14} aria-hidden="true" /> Edit
                                  </button>
                                  <button
                                    type="button"
                                    className={`btn-danger ${pendingDeleteId === task.id ? 'confirming' : ''}`}
                                    onClick={() => deleteTask(task.id)}
                                    aria-label={`${pendingDeleteId === task.id ? 'Confirm deletion of' : 'Delete'} task ${task.title}`}
                                  >
                                    <Trash2 size={15} aria-hidden="true" />
                                    {pendingDeleteId === task.id ? 'Confirm delete' : 'Delete'}
                                  </button>
                                </div>
                                <p className="mobile-sheet-note">Notes, history, and recurring schedules are available on desktop.</p>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ) : (
            <section
              id="action-plan-panel-reminders"
              role="tabpanel"
              aria-labelledby="action-plan-tab-reminders"
              className="workflow-section action-plan-panel"
            >
              {loading ? (
                <div className="workflow-task-empty" role="status">Loading reminders…</div>
              ) : activeReminders.length === 0 ? (
                <div className="workflow-task-empty"><Bell size={18} aria-hidden="true" /> No scheduled reminders.</div>
              ) : (
                <div className="workflow-task-list">
                  {activeReminders.map(reminder => {
                    const businessName = businessNames.get(reminder.business_id);
                    return (
                      <div className="mobile-task-card" key={reminder.id}>
                        <div className="mobile-task-card-row">
                          <div className="mobile-task-summary">
                            <strong>{reminder.title}</strong>
                            <small>
                              {formatDateTime(reminder.snoozed_until || reminder.remind_at)}
                              {isAllScope && businessName ? ` · ${businessName}` : ''}
                            </small>
                          </div>
                          <button
                            type="button"
                            className="mobile-task-expand"
                            onClick={() => updateReminder(reminder.id, { status: 'dismissed' })}
                            aria-label={`Dismiss reminder ${reminder.title}`}
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </div>
                        <div className="mobile-task-details-actions" style={{ marginTop: 6 }}>
                          <button
                            type="button"
                            className="btn-ghost"
                            onClick={() => updateReminder(reminder.id, { status: 'snoozed', snoozed_until: new Date(Date.now() + 86400000).toISOString() })}
                          >
                            Snooze 1 day
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          <p className="mobile-desktop-hint">Use desktop for stats, recurring rules, and task notes/history.</p>

          {mobileAddOpen && (
            <div className="mobile-sheet-overlay" role="presentation" onClick={() => setMobileAddOpen(false)}>
              <div className="mobile-sheet" role="dialog" aria-modal="true" aria-label={activeTab === 'actions' ? 'Add action' : 'Add reminder'} onClick={event => event.stopPropagation()}>
                <div className="mobile-sheet-header">
                  <h3>{activeTab === 'actions' ? 'Add action' : 'Add reminder'}</h3>
                  <button type="button" className="icon-btn" aria-label="Close" onClick={() => setMobileAddOpen(false)}>
                    <X size={20} aria-hidden="true" />
                  </button>
                </div>
                {activeTab === 'actions' ? (
                  <form className="mobile-sheet-form" onSubmit={createTask}>
                    <label>
                      What needs to be done?
                      <input
                        className="form-input"
                        value={newTaskTitle}
                        onChange={event => setNewTaskTitle(event.target.value)}
                        placeholder="e.g. Confirm project deadline"
                        maxLength={240}
                        required
                        disabled={saving}
                        autoFocus
                      />
                    </label>
                    <label>
                      Due date (optional)
                      <input
                        className="form-input"
                        type="date"
                        value={newTaskDueDate}
                        onChange={event => setNewTaskDueDate(event.target.value)}
                        disabled={saving}
                      />
                    </label>
                    {isAllScope && (
                      <label>
                        Business
                        <select
                          className="form-input"
                          value={newTaskBusinessId}
                          onChange={event => setNewTaskBusinessId(event.target.value)}
                          disabled={saving}
                        >
                          {businesses.map(business => (
                            <option key={business.id} value={business.id}>{business.name}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    <p className="mobile-sheet-note">Set recurring schedules on desktop.</p>
                    <div className="mobile-sheet-actions">
                      <button type="button" className="btn-ghost" onClick={() => setMobileAddOpen(false)}>Cancel</button>
                      <button type="submit" className="btn-primary" disabled={saving || !newTaskTitle.trim()}>
                        {saving ? 'Saving…' : 'Save action'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <form className="mobile-sheet-form" onSubmit={createReminder}>
                    <label>
                      Reminder title
                      <input
                        className="form-input"
                        value={newReminderTitle}
                        onChange={event => setNewReminderTitle(event.target.value)}
                        placeholder="e.g. Send client follow-up"
                        maxLength={240}
                        required
                        disabled={saving}
                        autoFocus
                      />
                    </label>
                    <label>
                      Date & time
                      <input
                        className="form-input"
                        type="datetime-local"
                        value={newReminderAt}
                        onChange={event => setNewReminderAt(event.target.value)}
                        required
                        disabled={saving}
                      />
                    </label>
                    {isAllScope && (
                      <label>
                        Business
                        <select
                          className="form-input"
                          value={newReminderBusinessId}
                          onChange={event => setNewReminderBusinessId(event.target.value)}
                          disabled={saving}
                        >
                          {businesses.map(business => (
                            <option key={business.id} value={business.id}>{business.name}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    <div className="mobile-sheet-actions">
                      <button type="button" className="btn-ghost" onClick={() => setMobileAddOpen(false)}>Cancel</button>
                      <button type="submit" className="btn-primary" disabled={saving || !newReminderTitle.trim() || !newReminderAt}>
                        {saving ? 'Saving…' : 'Save reminder'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}

          {mobileFiltersOpen && (
            <div className="mobile-sheet-overlay" role="presentation" onClick={() => setMobileFiltersOpen(false)}>
              <div className="mobile-sheet" role="dialog" aria-modal="true" aria-label="Filter actions" onClick={event => event.stopPropagation()}>
                <div className="mobile-sheet-header">
                  <h3>Filter actions</h3>
                  <button type="button" className="icon-btn" aria-label="Close filters" onClick={() => setMobileFiltersOpen(false)}>
                    <X size={20} aria-hidden="true" />
                  </button>
                </div>
                <div className="mobile-sheet-form">
                  <div>
                    <p className="mobile-sheet-note" style={{ marginBottom: 8, fontWeight: 600 }}>Status</p>
                    <div className="mobile-filter-group">
                      {STATUS_FILTERS.map(option => (
                        <button
                          key={option.value}
                          type="button"
                          className={`action-filter-pill ${statusFilter === option.value ? 'active' : ''}`}
                          aria-pressed={statusFilter === option.value}
                          onClick={() => setStatusFilter(option.value)}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="mobile-sheet-note" style={{ marginBottom: 8, fontWeight: 600 }}>Source</p>
                    <div className="mobile-filter-group">
                      {SOURCE_FILTERS.map(option => (
                        <button
                          key={option.value}
                          type="button"
                          className={`action-filter-pill ${sourceFilter === option.value ? 'active' : ''}`}
                          aria-pressed={sourceFilter === option.value}
                          onClick={() => setSourceFilter(option.value)}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="mobile-sheet-actions">
                    <button type="button" className="btn-ghost" onClick={() => { setStatusFilter('active'); setSourceFilter('all'); }}>Reset</button>
                    <button type="button" className="btn-primary" onClick={() => setMobileFiltersOpen(false)}>Done</button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="workflow-stat-grid action-plan-stats" aria-label="Action Plan summary">
            <div className="workflow-stat glass-panel"><span>Open actions</span><strong>{loading ? '—' : openCount}</strong></div>
            <div className={`workflow-stat glass-panel ${overdueCount > 0 ? 'is-overdue' : ''}`}><span>Overdue</span><strong>{loading ? '—' : overdueCount}</strong></div>
            <div className="workflow-stat glass-panel"><span>Completed</span><strong>{loading ? '—' : `${doneCount}/${tasks.length}`}</strong></div>
            <div className="workflow-stat glass-panel"><span>Active reminders</span><strong>{loading ? '—' : activeReminders.length}</strong></div>
          </div>

          <div className="action-plan-tabs" role="tablist" aria-label="Action Plan sections">
            {TABS.map((tab, index) => {
              const selected = activeTab === tab.id;
              const badgeCount = tab.id === 'actions' ? openCount : activeReminders.length;
              return (
                <button
                  key={tab.id}
                  id={`action-plan-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`action-plan-panel-${tab.id}`}
                  tabIndex={selected ? 0 : -1}
                  className={`action-plan-tab ${selected ? 'active' : ''}`}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={event => handleTabKeyDown(event, index)}
                >
                  {tab.id === 'actions' ? <ClipboardCheck size={16} aria-hidden="true" /> : <Bell size={16} aria-hidden="true" />}
                  <span>{tab.label}</span>
                  <span className="action-plan-tab-count">{loading ? '—' : badgeCount}</span>
                </button>
              );
            })}
          </div>

          {activeTab === 'actions' ? (
            <section
              id="action-plan-panel-actions"
              role="tabpanel"
              aria-labelledby="action-plan-tab-actions"
              className="workflow-section action-plan-panel"
            >
              <form className={`workflow-task-form glass-panel ${isAllScope ? 'has-business-picker' : ''}`} onSubmit={createTask}>
                <label className="sr-only" htmlFor="new-workflow-task">Task title</label>
                <input
                  id="new-workflow-task"
                  className="form-input"
                  value={newTaskTitle}
                  onChange={event => setNewTaskTitle(event.target.value)}
                  placeholder="Add an action item"
                  maxLength={240}
                  disabled={saving}
                />
                {isAllScope && (
                  <select
                    className="form-input"
                    aria-label="Business for new action"
                    value={newTaskBusinessId}
                    onChange={event => setNewTaskBusinessId(event.target.value)}
                    disabled={saving}
                  >
                    {businesses.map(business => (
                      <option key={business.id} value={business.id}>
                        {business.name}
                      </option>
                    ))}
                  </select>
                )}
                <label className="sr-only" htmlFor="new-workflow-due-date">Due date</label>
                <input
                  id="new-workflow-due-date"
                  className="form-input task-date-input"
                  type="date"
                  value={newTaskDueDate}
                  onChange={event => setNewTaskDueDate(event.target.value)}
                  disabled={saving}
                />
                <select
                  className="form-input"
                  aria-label="Task recurrence"
                  value={newTaskRecurrence}
                  onChange={event => setNewTaskRecurrence(event.target.value)}
                  disabled={saving}
                >
                  <option value="">Does not repeat</option>
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="yearly">Yearly</option>
                </select>
                <button type="submit" className="btn-primary" disabled={saving || !newTaskTitle.trim()}>
                  <Plus size={16} aria-hidden="true" /> Add task
                </button>
              </form>

              <div className="action-plan-filters" aria-label="Filter actions">
                <div className="action-plan-filter-group" role="group" aria-label="Status filter">
                  {STATUS_FILTERS.map(option => (
                    <button
                      key={option.value}
                      type="button"
                      className={`action-filter-pill ${statusFilter === option.value ? 'active' : ''}`}
                      aria-pressed={statusFilter === option.value}
                      onClick={() => setStatusFilter(option.value)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                <select
                  className="form-input action-source-filter"
                  aria-label="Filter by source"
                  value={sourceFilter}
                  onChange={event => setSourceFilter(event.target.value)}
                >
                  {SOURCE_FILTERS.map(option => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>

              {loading ? (
                <div className="workflow-task-empty" role="status">Loading your actions…</div>
              ) : tasks.length === 0 ? (
                <div className="workflow-empty glass-panel action-plan-empty-card">
                  <div className="workflow-empty-icon"><FileText size={26} aria-hidden="true" /></div>
                  <h3>No actions saved yet</h3>
                  <p>Upload a PDF and ask BizGuide for next steps, or add your first action item above.</p>
                  <div className="action-plan-empty-actions">
                    <button type="button" className="btn-primary" onClick={() => onNavigate?.('upload')}>
                      <UploadCloud size={16} aria-hidden="true" /> Upload a PDF
                    </button>
                    <button type="button" className="btn-ghost" onClick={() => onNavigate?.('chat')}>
                      <MessageSquare size={16} aria-hidden="true" /> Ask BizGuide
                    </button>
                  </div>
                </div>
              ) : filteredTasks.length === 0 ? (
                <div className="workflow-task-empty">
                  <CheckCircle2 size={18} aria-hidden="true" />
                  <span>No actions match the selected filters.</span>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => { setStatusFilter('all'); setSourceFilter('all'); }}
                  >
                    Show all
                  </button>
                </div>
              ) : (
                <div className="workflow-task-list">
                  {filteredTasks.map(task => {
                    const isEditing = editingTaskId === task.id;
                    const overdue = isTaskOverdue(task);
                    const businessName = businessNames.get(task.business_id);
                    return (
                      <div className={`workflow-task-row glass-panel status-${task.status} ${overdue ? 'is-overdue' : ''}`} key={task.id}>
                        <div className="workflow-task-main">
                          {isEditing ? (
                            <form className="task-inline-edit-form" onSubmit={event => saveEdit(event, task.id)}>
                              <input
                                className="form-input"
                                aria-label={`Edit title for ${task.title}`}
                                value={editDraft.title}
                                onChange={event => setEditDraft(current => ({ ...current, title: event.target.value }))}
                                maxLength={240}
                                required
                                disabled={saving}
                              />
                              <input
                                className="form-input task-date-input"
                                type="date"
                                aria-label={`Edit due date for ${task.title}`}
                                value={editDraft.due_date}
                                onChange={event => setEditDraft(current => ({ ...current, due_date: event.target.value }))}
                                disabled={saving}
                              />
                              {editDraft.due_date && (
                                <button
                                  type="button"
                                  className="btn-ghost"
                                  onClick={() => setEditDraft(current => ({ ...current, due_date: '' }))}
                                  disabled={saving}
                                >
                                  Clear date
                                </button>
                              )}
                              <div className="task-inline-edit-actions">
                                <button type="submit" className="btn-primary" disabled={saving || !editDraft.title.trim()}>
                                  <Check size={15} aria-hidden="true" /> Save
                                </button>
                                <button type="button" className="btn-ghost" onClick={cancelEditing} disabled={saving}>
                                  <X size={15} aria-hidden="true" /> Cancel
                                </button>
                              </div>
                            </form>
                          ) : (
                            <>
                              <div className="workflow-task-title-row">
                                <div className="workflow-task-title">{task.title}</div>
                                {isAllScope && businessName && (
                                  <span className="task-badge task-badge-business">{businessName}</span>
                                )}
                                {overdue && (
                                  <span className="task-badge task-badge-overdue">Overdue</span>
                                )}
                              </div>
                              {task.source_action_id && (
                                <div className="task-origin">
                                  <span>Document-based action · user confirmed</span>
                                  {task.source_message_id && onOpenConversation && (
                                    <button
                                      type="button"
                                      className="btn-ghost"
                                      onClick={async () => {
                                        try {
                                          const { listConversations } = await import('../lib/corePersistence');
                                          const conversations = await listConversations();
                                          const conversation = conversations.find(item => item.messages.some(message => message.id === task.source_message_id));
                                          if (conversation) onOpenConversation(conversation.id);
                                          else setError('The original conversation is unavailable. Retained evidence is shown below.');
                                        } catch {
                                          setError('The original conversation could not be loaded.');
                                        }
                                      }}
                                    >
                                      Open original answer
                                    </button>
                                  )}
                                  {task.evidence_refs?.map((citation, index) => (
                                    <details key={citation.evidence_id || index}>
                                      <summary>
                                        Original evidence · {citation.file_name || 'Document'}
                                        {citation.page_number ? ` · page ${citation.page_number}` : ''}
                                      </summary>
                                      <p>{citation.snippet}</p>
                                    </details>
                                  ))}
                                </div>
                              )}
                              <div className="workflow-task-meta">
                                {formatDate(task.due_date)}
                                {task.recurrence_rule?.frequency ? ` · Repeats ${task.recurrence_rule.frequency}` : ''}
                              </div>
                            </>
                          )}
                        </div>
                        {!isEditing && (
                          <div className="workflow-task-actions">
                            <select
                              className="form-input task-status-select"
                              aria-label={`Status for ${task.title}`}
                              value={task.status}
                              onChange={event => updateTask(task.id, { status: event.target.value })}
                            >
                              {TASK_STATUSES.map(option => (
                                <option key={option.value} value={option.value}>{option.label}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="btn-ghost"
                              onClick={() => startEditing(task)}
                              aria-label={`Edit task ${task.title}`}
                            >
                              <Edit2 size={14} aria-hidden="true" /> Edit
                            </button>
                            <button type="button" className="btn-ghost" onClick={() => loadTaskDetails(task.id)}>
                              {taskDetails[task.id]?.open ? 'Hide details' : 'Notes & history'}
                            </button>
                            <button
                              type="button"
                              className={`icon-btn task-delete-button ${pendingDeleteId === task.id ? 'confirming' : ''}`}
                              onClick={() => deleteTask(task.id)}
                              aria-label={`${pendingDeleteId === task.id ? 'Confirm deletion of' : 'Delete'} task ${task.title}`}
                              title={pendingDeleteId === task.id ? 'Click again to confirm deletion' : 'Delete task'}
                            >
                              <Trash2 size={16} aria-hidden="true" />
                              {pendingDeleteId === task.id && <span>Confirm delete</span>}
                            </button>
                          </div>
                        )}
                        {taskDetails[task.id]?.open && (
                          <div className="task-detail-panel">
                            <p>
                              <strong>Schedule:</strong>{' '}
                              {task.recurrence_rule?.frequency
                                ? `${task.recurrence_rule.frequency}, occurrence ${task.occurrence_number}`
                                : 'One-time action'}
                            </p>
                            <div>
                              <strong>Notes & evidence:</strong>
                              {taskDetails[task.id].evidence?.length ? (
                                <ul>
                                  {taskDetails[task.id].evidence.map(item => (
                                    <li key={item.id}>{item.title}{item.note ? ` — ${item.note}` : ''}</li>
                                  ))}
                                </ul>
                              ) : (
                                <p>No notes attached yet.</p>
                              )}
                            </div>
                            <div className="task-note-form">
                              <input
                                className="form-input"
                                aria-label={`Completion note for ${task.title}`}
                                value={taskNote[task.id] || ''}
                                onChange={event => setTaskNote(current => ({ ...current, [task.id]: event.target.value }))}
                                placeholder="Add a completion note"
                              />
                              <button type="button" className="btn-ghost" onClick={() => addTaskNote(task)}>
                                Add note
                              </button>
                            </div>
                            <div>
                              <strong>Status history:</strong>
                              {taskDetails[task.id].history?.length ? (
                                <ul>
                                  {taskDetails[task.id].history.map(item => (
                                    <li key={item.id}>
                                      {item.from_status || 'created'} → {item.to_status} · {formatDateTime(item.changed_at)}
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <p>No status changes yet.</p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ) : (
            <section
              id="action-plan-panel-reminders"
              role="tabpanel"
              aria-labelledby="action-plan-tab-reminders"
              className="workflow-section action-plan-panel"
            >
              <p className="action-plan-helper">
                Default in-app alerts are scheduled 30, 14, 7, and 1 day before the reminder date in your timezone.
              </p>
              <form className={`workflow-reminder-form glass-panel ${isAllScope && !newReminderTaskId ? 'has-business-picker' : ''}`} onSubmit={createReminder}>
                <input
                  className="form-input"
                  aria-label="Reminder title"
                  value={newReminderTitle}
                  onChange={event => setNewReminderTitle(event.target.value)}
                  placeholder="Reminder title"
                  maxLength={240}
                  disabled={saving}
                />
                <select
                  className="form-input"
                  aria-label="Link to action"
                  value={newReminderTaskId}
                  onChange={event => setNewReminderTaskId(event.target.value)}
                  disabled={saving}
                >
                  <option value="">General business reminder</option>
                  {linkableTasks.map(task => (
                    <option key={task.id} value={task.id}>
                      {truncateLabel(task.title)}
                      {isAllScope && businessNames.get(task.business_id) ? ` (${businessNames.get(task.business_id)})` : ''}
                    </option>
                  ))}
                </select>
                {isAllScope && !newReminderTaskId && (
                  <select
                    className="form-input"
                    aria-label="Business for reminder"
                    value={newReminderBusinessId}
                    onChange={event => setNewReminderBusinessId(event.target.value)}
                    disabled={saving}
                  >
                    {businesses.map(business => (
                      <option key={business.id} value={business.id}>
                        {business.name}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  className="form-input task-date-input"
                  aria-label="Reminder date and time"
                  type="datetime-local"
                  value={newReminderAt}
                  onChange={event => setNewReminderAt(event.target.value)}
                  disabled={saving}
                />
                <button type="submit" className="btn-primary" disabled={saving || !newReminderTitle.trim() || !newReminderAt}>
                  <Bell size={16} aria-hidden="true" /> Add reminder
                </button>
              </form>

              {loading ? (
                <div className="workflow-task-empty" role="status">Loading reminders…</div>
              ) : activeReminders.length === 0 ? (
                <div className="workflow-task-empty"><Bell size={18} aria-hidden="true" /> No scheduled reminders.</div>
              ) : (
                <div className="workflow-task-list">
                  {activeReminders.map(reminder => {
                    const linkedTask = reminder.task_id ? taskById.get(reminder.task_id) : null;
                    const businessName = businessNames.get(reminder.business_id);
                    return (
                      <div className="workflow-task-row glass-panel" key={reminder.id}>
                        <div className="workflow-task-main">
                          <div className="workflow-task-title-row">
                            <div className="workflow-task-title">{reminder.title}</div>
                            {isAllScope && businessName && (
                              <span className="task-badge task-badge-business">{businessName}</span>
                            )}
                          </div>
                          <div className="workflow-task-meta">
                            {formatDateTime(reminder.snoozed_until || reminder.remind_at)} · {reminder.timezone}
                            {linkedTask ? ` · Linked: ${truncateLabel(linkedTask.title, 44)}` : ''}
                          </div>
                        </div>
                        <div className="workflow-task-actions">
                          <button
                            type="button"
                            className="btn-ghost"
                            onClick={() => updateReminder(reminder.id, { status: 'snoozed', snoozed_until: new Date(Date.now() + 86400000).toISOString() })}
                          >
                            Snooze 1 day
                          </button>
                          <button
                            type="button"
                            className="icon-btn task-delete-button"
                            onClick={() => updateReminder(reminder.id, { status: 'dismissed' })}
                            aria-label={`Dismiss reminder ${reminder.title}`}
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
};

export default ActionPlan;
