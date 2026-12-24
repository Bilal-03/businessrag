import React, { lazy, Suspense, useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Download, Send, Paperclip, Building2, Flag, ThumbsUp, SlidersHorizontal, X } from 'lucide-react';
import Sidebar from './components/Sidebar';
import WorkspaceHeader from './components/WorkspaceHeader';
import WorkspaceDashboard from './components/WorkspaceDashboard';
import ConversationHistory from './components/ConversationHistory';
import ActionSuggestions from './components/ActionSuggestions';
import DocumentPicker from './components/DocumentPicker';
import { startWorkflow, trackWorkflow } from './lib/workflowTelemetry';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { captureEvent, captureException, durationBucket, lengthBucket, sizeBucket } from './lib/observability';
import { formatConversationTitle } from './lib/formatTitle';
import { useIsMobile } from './lib/useIsMobile';
import {
  deleteAllConversations,
  deleteBusiness,
  deleteConversation,
  ensureCoreCutover,
  listBusinesses,
  listConversations,
  newUuid,
  saveBusiness,
  saveConversation,
} from './lib/corePersistence';
import './App.css';
import './components/WorkspaceMobile.css';

const MyBusinesses = lazy(() => import('./components/MyBusinesses.jsx'));
const UploadDocuments = lazy(() => import('./components/UploadDocuments.jsx'));
const ActionPlan = lazy(() => import('./components/ActionPlan.jsx'));
const Settings = lazy(() => import('./components/Settings.jsx'));
const Auth = lazy(() => import('./components/Auth.jsx'));
const MarkdownMessage = lazy(() => import('./components/MarkdownMessage.jsx'));

function PanelFallback() {
  return (
    <div className="panel-loading" role="status" aria-live="polite" aria-busy="true">
      <span className="panel-loading-mark" aria-hidden="true"><img src="/brand/bizguide-ai-mark.svg" alt="" /></span>
      Loading workspace…
    </div>
  );
}

const DEFAULT_API_URL = import.meta.env.VITE_API_URL || 'https://businessrag.onrender.com';
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const SESSION_STORAGE_KEYS = [
  'bizguide_profile',
  'bizguide_notifications',
  'bizguide_accent',
  'bizguide_api_url',
];

const STARTER_PROMPTS = [
  { label: 'Understand this document', query: 'Summarize the key facts in the selected document and show supporting evidence.', goal: 'understand' },
  { label: 'Find my next steps', query: 'What practical next steps are supported by the selected document? What information is missing?', goal: 'next_steps' },
];

const EMPTY_USER_PROFILE = { name: '', email: '', company: '' };
const CITATION_PREVIEW_LENGTH = 180;

function generateTitle(firstMessage) {
  const cleaned = formatConversationTitle(firstMessage, '');
  if (!cleaned) return 'New Conversation';
  const words = cleaned.split(' ').slice(0, 6).join(' ');
  return words.length < cleaned.length ? words + '…' : words;
}

async function readApiResponse(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

async function readChatStream(response, onUpdate) {
  if (!response.body) throw new Error('Streaming is not available in this browser.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const result = { answer: '', citations: [], context_used: null, grounding: 'general', agent_type: 'General Agent' };

  const consumeEvent = (rawEvent) => {
    const lines = rawEvent.split(/\r?\n/);
    let eventName = 'message';
    let data = '';
    lines.forEach(line => {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      if (line.startsWith('data:')) data += line.slice(5).trim();
    });
    if (!data) return;
    let payload = {};
    try { payload = JSON.parse(data); } catch { return; }
    if (eventName === 'meta' || eventName === 'result') {
      Object.assign(result, payload);
      if (eventName === 'result') onUpdate({ ...result });
    } else if (eventName === 'token') {
      result.answer += payload.text || '';
      onUpdate({ ...result });
    } else if (eventName === 'error') {
      const error = new Error(payload.detail || 'We could not generate an answer.');
      error.requestId = payload.request_id;
      error.status = payload.status_code;
      throw error;
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
    const events = buffer.split(/\r?\n\r?\n/);
    buffer = events.pop() || '';
    events.forEach(consumeEvent);
    if (done) break;
  }
  if (buffer.trim()) consumeEvent(buffer);
  if (!result.answer.trim()) throw new Error('The response stream ended without an answer.');
  return result;
}

function getApiError(data, response, fallback) {
  const requestId = data?.request_id || response?.headers?.get('X-Request-ID');
  const detail = typeof data?.detail === 'string' ? data.detail : fallback;
  return { detail, requestId };
}

const RETRYABLE_CHAT_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

function isTransientChatError(error) {
  if (Number.isFinite(error?.status)) return RETRYABLE_CHAT_STATUSES.has(error.status);
  return /load failed|failed to fetch|network|timeout|response stream/i.test(String(error?.message || '').toLowerCase());
}

function userFacingChatError(error) {
  const message = String(error?.message || '');
  if (!error?.status && /load failed|failed to fetch|network|timeout/i.test(message.toLowerCase())) {
    return 'The chat service was temporarily unreachable. We retried once; please try again.';
  }
  return message || 'We could not generate an answer. Please try again.';
}

function formatEvidenceDate(value) {
  if (!value) return '';
  const dateValue = String(value).slice(0, 10);
  const date = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function evidenceStatusLabel(status) {
  return {
    partially_supported: 'Partial support',
    cannot_verify: 'Not verified from selected documents',
    general_guidance: 'General guidance',
  }[status] || String(status || '').replaceAll('_', ' ');
}

function evidenceStatusHelp(status, formattedDate) {
  const dateNote = formattedDate
    ? ` The evaluation date is ${formattedDate}; it does not mean the uploaded document was published or updated on that date.`
    : '';
  if (status === 'partially_supported') {
    return `Some of this answer is supported by the selected documents, but the complete answer is not fully verified.${dateNote}`;
  }
  if (status === 'cannot_verify') return `The selected documents did not support a complete answer.${dateNote}`;
  return 'This is general guidance based on model knowledge (not live web search). Verify current legal, tax, and factual specifics against official sources.';
}

function partitionCitations(message) {
  const citations = Array.isArray(message?.citations) ? message.citations : [];
  if (!citations.length) return { cited: [], other: [] };
  const citedNumbers = new Set();
  for (const match of String(message?.content || '').matchAll(/\[(\d+)\]/g)) {
    citedNumbers.add(Number(match[1]));
  }
  for (const action of message?.suggestedActions || []) {
    for (const ref of action?.citation_refs || []) {
      const parsed = Number(String(ref).replace('document:', ''));
      if (Number.isInteger(parsed) && parsed > 0) citedNumbers.add(parsed);
    }
  }
  const entries = citations.map((citation, index) => ({
    citation,
    index,
    number: index + 1,
    hasSamePageDuplicate: !citation.anchor && citations.some(
      (other, otherIndex) =>
        otherIndex !== index &&
        other.document_id === citation.document_id &&
        other.page_number === citation.page_number,
    ),
  }));
  if (citedNumbers.size === 0) return { cited: entries, other: [] };
  const cited = entries.filter(entry => citedNumbers.has(entry.number));
  if (!cited.length) return { cited: entries, other: [] };
  const other = entries.filter(entry => !citedNumbers.has(entry.number));
  return { cited, other };
}

function CitationSnippet({ snippet }) {
  const [expanded, setExpanded] = useState(false);
  const text = String(snippet || 'Citation available.').trim() || 'Citation available.';
  const canExpand = text.length > CITATION_PREVIEW_LENGTH || /\r?\n/.test(text);

  return (
    <div className="citation-snippet-block">
      <div className={`citation-snippet ${expanded ? 'is-expanded' : 'is-collapsed'}`}>
        “{text}”
      </div>
      {canExpand && (
        <button
          type="button"
          className="citation-expand-button"
          aria-expanded={expanded}
          onClick={() => setExpanded(current => !current)}
        >
          {expanded ? 'See less' : 'See more'}
        </button>
      )}
    </div>
  );
}

async function requestChatResponse({ apiUrl, accessToken, requestBody, onStreamUpdate, onRetry }) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      let response = await fetch(`${apiUrl}/api/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: requestBody,
      });
      let data;
      let usedStreaming = false;

      if (response.status === 404 || response.status === 405) {
        // Keep the public beta compatible with an older backend during rollout.
        response = await fetch(`${apiUrl}/api/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: requestBody,
        });
        data = await readApiResponse(response);
      } else if (response.ok) {
        usedStreaming = true;
        data = await readChatStream(response, onStreamUpdate);
      } else {
        data = await readApiResponse(response);
      }

      if (!response.ok) {
        const { detail, requestId } = getApiError(data, response, 'We could not generate an answer.');
        const error = new Error(detail);
        error.requestId = requestId;
        error.status = response.status;
        throw error;
      }
      return { data, usedStreaming };
    } catch (error) {
      lastError = error;
      if (attempt === 1 || !isTransientChatError(error)) throw error;
      onRetry?.(attempt + 1, error);
      await new Promise(resolve => window.setTimeout(resolve, 800));
    }
  }
  throw lastError || new Error('We could not generate an answer.');
}

/** Fire a real browser notification if permission granted and page is not focused */
function fireNotification(title, body) {
  if (typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible' && document.hasFocus()) return;
  try {
    new Notification(title, { body, icon: '/brand/bizguide-ai-app-icon.svg', badge: '/brand/bizguide-ai-app-icon.svg' });
  } catch {}
}

function App({ initialAuthMode = 'signin' } = {}) {
  const [currentView, setCurrentView]     = useState('dashboard');
  const [messages, setMessages]           = useState([]);
  const [input, setInput]                 = useState('');
  const [useBusinessContext, setUseBusinessContext] = useState(false);
  const [useDocumentContext, setUseDocumentContext] = useState(false);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState([]);
  const [analysisGoal, setAnalysisGoal] = useState('understand');
  const [sourceRevision, setSourceRevision] = useState(0);
  const [sourcePickerOpen, setSourcePickerOpen] = useState(true);
  const workflowRef = useRef(null);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const [isTyping, setIsTyping]           = useState(false);
  const [isRetrying, setIsRetrying]       = useState(false);
  const [isUploading, setIsUploading]     = useState(false);
  const [conversations, setConversations] = useState([]);
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  const [activeConvId, setActiveConvId]   = useState(null);
  // Keep the desktop sidebar open, while starting compact navigation on phones.
  // This only affects presentation; navigation and application state stay the same.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
  );
  const [apiUrl, setApiUrl]               = useState(DEFAULT_API_URL);
  const [session, setSession]             = useState(null);
  const [userProfile, setUserProfile]     = useState(EMPTY_USER_PROFILE);
  const [businesses, setBusinesses]       = useState([]);
  const [activeBusinessId, setActiveBusinessId] = useState(null);
  const [activeBusinessProfile, setActiveBusinessProfile] = useState(null);
  const [persistenceStatus, setPersistenceStatus] = useState('loading');
  const [persistenceMessage, setPersistenceMessage] = useState('');
  const [isAuthLoading, setIsAuthLoading] = useState(isSupabaseConfigured);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(initialAuthMode === 'recovery');
  const [feedbackState, setFeedbackState] = useState({});
  const fileInputRef = useRef(null);
  const chatInputRef = useRef(null);
  const chatContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const currentConvIdRef = useRef(null);
  const sessionUserIdRef = useRef(null);

  useEffect(() => {
    captureEvent('app_loaded');
  }, []);

  useEffect(() => {
    captureEvent('workspace_viewed', { view: currentView });
  }, [currentView]);

  const resetClientState = useCallback((previousUserId = sessionUserIdRef.current) => {
    setMessages([]);
    setConversations([]);
    setBusinesses([]);
    setInput('');
    setUseBusinessContext(false);
    setUseDocumentContext(false);
    setSelectedDocumentIds([]);
    workflowRef.current = null;
    setIsRetrying(false);
    setActiveConvId(null);
    currentConvIdRef.current = null;
    setCurrentView('dashboard');
    setApiUrl(DEFAULT_API_URL);
    setUserProfile(EMPTY_USER_PROFILE);
    setActiveBusinessId(null);
    setActiveBusinessProfile(null);
    if (previousUserId) {
      localStorage.removeItem(`bizguide_active_business:${previousUserId}`);
      localStorage.removeItem(`bizguide_active_business_profile:${previousUserId}`);
      SESSION_STORAGE_KEYS.forEach(key => localStorage.removeItem(`${key}:${previousUserId}`));
    }
    localStorage.removeItem('bizguide_active_business');
    SESSION_STORAGE_KEYS.forEach(key => localStorage.removeItem(key));
  }, []);

  const applySession = useCallback((nextSession) => {
    const nextUserId = nextSession?.user?.id || null;
    const previousUserId = sessionUserIdRef.current;
    if (previousUserId && previousUserId !== nextUserId) {
      resetClientState(previousUserId);
    }
    sessionUserIdRef.current = nextUserId;
    setSession(currentSession => {
      // Supabase may return a fresh session object for the same token. Avoid
      // turning that identity-only change into another auth bootstrap render.
      if (
        currentSession?.user?.id === nextSession?.user?.id &&
        currentSession?.access_token === nextSession?.access_token &&
        currentSession?.refresh_token === nextSession?.refresh_token &&
        currentSession?.expires_at === nextSession?.expires_at
      ) {
        return currentSession;
      }
      return nextSession;
    });
  }, [resetClientState]);

  // Supabase Auth Listener
  useEffect(() => {
    if (!isSupabaseConfigured) {
      applySession(null);
      setIsAuthLoading(false);
      return undefined;
    }
    let active = true;
    supabase.auth.getSession().then(({ data: { session: nextSession } }) => {
      if (!active) return;
      applySession(nextSession);
      setIsAuthLoading(false);
    }).catch(() => {
      if (!active) return;
      applySession(null);
      setIsAuthLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') setIsPasswordRecovery(true);
      if (event === 'SIGNED_OUT') setIsPasswordRecovery(false);
      applySession(nextSession);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [applySession]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) {
      setUserProfile(EMPTY_USER_PROFILE);
      return;
    }

    try {
      const savedProfile = JSON.parse(localStorage.getItem(`bizguide_profile:${userId}`) || 'null');
      setUserProfile(savedProfile && typeof savedProfile === 'object'
        ? { ...EMPTY_USER_PROFILE, ...savedProfile }
        : EMPTY_USER_PROFILE);
    } catch {
      setUserProfile(EMPTY_USER_PROFILE);
    }
  }, [session?.user?.id]);

  // Load normalized core data + settings. The legacy user_data row is used
  // only once by ensureCoreCutover(), never as a live write target.
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;
    let cancelled = false;

    if (import.meta.env.DEV) {
      const savedUrl = localStorage.getItem(`bizguide_api_url:${userId}`);
      if (savedUrl) setApiUrl(savedUrl);
    }
    
    setPersistenceStatus('loading');
    setPersistenceMessage('');
    ensureCoreCutover(userId)
      .then(async result => {
        if (cancelled || sessionUserIdRef.current !== userId) return;
        if (!result.ready) {
          setPersistenceStatus('unavailable');
          setPersistenceMessage(result.error?.message || 'Apply the core Supabase migration before using saved workspace data.');
          setConversations([]);
          setBusinesses([]);
          return;
        }
        const [nextConversations, nextBusinesses] = await Promise.all([listConversations(), listBusinesses()]);
        if (cancelled || sessionUserIdRef.current !== userId) return;
        // Preserve a conversation created while the initial persistence read
        // was still in flight. The server response can legitimately predate
        // that optimistic client-side conversation.
        setConversations(current => {
          const serverIds = new Set(nextConversations.map(conversation => conversation.id));
          const optimistic = current.filter(conversation => !serverIds.has(conversation.id) && conversation.messages?.length);
          return [...optimistic, ...nextConversations];
        });
        setBusinesses(nextBusinesses);
        setPersistenceStatus('ready');
        setPersistenceMessage('');
      })
      .catch(error => {
        if (cancelled) return;
        setPersistenceStatus('unavailable');
        setPersistenceMessage(error.message || 'Apply the core Supabase migration before using saved workspace data.');
        setConversations([]);
        setBusinesses([]);
      });

    const savedAccent = localStorage.getItem(`bizguide_accent:${userId}`);
    if (savedAccent) {
      const ACCENT_COLORS = [
        { primary: '#9f3f29', secondary: '#7f321f' },
        { primary: '#52634d', secondary: '#394737' },
        { primary: '#8a5c18', secondary: '#684511' },
        { primary: '#8f4650', secondary: '#6d333c' },
      ];
      const idx = parseInt(savedAccent, 10);
      const palette = ACCENT_COLORS[idx] || ACCENT_COLORS[0];
      document.documentElement.style.setProperty('--color-accent', palette.primary);
      document.documentElement.style.setProperty('--color-accent-strong', palette.secondary);
      document.documentElement.style.setProperty('--color-accent-soft', `${palette.primary}1f`);
      document.documentElement.style.setProperty('--accent-primary', palette.primary);
      document.documentElement.style.setProperty('--accent-secondary', palette.secondary);
    }
    return () => { cancelled = true; };
  }, [session?.user?.id]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) {
      setActiveBusinessId(null);
      setActiveBusinessProfile(null);
      return;
    }
    const userKey = `bizguide_active_business:${userId}`;
    const profileKey = `bizguide_active_business_profile:${userId}`;
    const legacyKey = 'bizguide_active_business';
    const legacyValue = localStorage.getItem(legacyKey);
    const savedValue = localStorage.getItem(userKey) || legacyValue;
    let savedProfile = null;
    try {
      savedProfile = JSON.parse(localStorage.getItem(profileKey) || 'null');
    } catch {
      savedProfile = null;
    }
    if (savedValue && !localStorage.getItem(userKey)) localStorage.setItem(userKey, savedValue);
    localStorage.removeItem(legacyKey);
    const storedBusiness = businesses.find(business => business.id === savedValue);
    setActiveBusinessId(savedValue || null);
    setActiveBusinessProfile(storedBusiness || savedProfile);
  }, [businesses, session?.user?.id]);

  // Auto-scroll to bottom when messages change
  const scrollFrameRef = useRef(null);
  useEffect(() => {
    if (typeof window === 'undefined' || scrollFrameRef.current !== null) return;
    scrollFrameRef.current = window.requestAnimationFrame(() => {
      scrollFrameRef.current = null;
      messagesEndRef.current?.scrollIntoView({ behavior: isTyping ? 'auto' : 'smooth', block: 'end' });
    });
  }, [messages, isTyping]);

  useEffect(() => () => {
    if (typeof window !== 'undefined' && scrollFrameRef.current !== null) {
      window.cancelAnimationFrame(scrollFrameRef.current);
    }
  }, []);

  useEffect(() => {
    const inputElement = chatInputRef.current;
    if (!inputElement) return;
    inputElement.style.height = 'auto';
    inputElement.style.height = `${Math.min(inputElement.scrollHeight, 152)}px`;
  }, [input]);

  const saveConversations = useCallback((updated) => {
    setConversations(updated);
  }, []);

  const handleSelectBusiness = useCallback((businessId, profile = null) => {
    setSelectedDocumentIds([]);
    setActiveBusinessId(businessId || null);
    setActiveBusinessProfile(profile || null);
    if (session?.user?.id) {
      const userKey = `bizguide_active_business:${session.user.id}`;
      const profileKey = `bizguide_active_business_profile:${session.user.id}`;
      if (businessId) localStorage.setItem(userKey, businessId);
      else localStorage.removeItem(userKey);
      if (profile) localStorage.setItem(profileKey, JSON.stringify(profile));
      else localStorage.removeItem(profileKey);
    }
    if (businessId) captureEvent('business_selected');
  }, [session]);

  const handleBusinessesChange = useCallback((updated) => {
    const userId = session?.user?.id;
    if (!userId) return;
    const previous = businesses;
    setBusinesses(updated);
    const nextIds = new Set(updated.map(business => business.id));
    Promise.all([
      ...updated.map(business => saveBusiness(business, userId)),
      ...previous.filter(business => !nextIds.has(business.id)).map(business => deleteBusiness(business.id)),
    ]).then(async () => {
      const refreshed = await listBusinesses();
      setBusinesses(refreshed);
      const selected = refreshed.find(business => business.id === activeBusinessId);
      if (selected) handleSelectBusiness(selected.id, selected);
      setPersistenceStatus('ready');
    }).catch(error => {
      setPersistenceStatus('unavailable');
      setPersistenceMessage(error.message || 'The business profile could not be saved.');
    });
  }, [activeBusinessId, businesses, handleSelectBusiness, session?.user?.id]);

  const handleProfileSaved = useCallback((profile) => {
    setUserProfile({ ...EMPTY_USER_PROFILE, ...profile });
  }, []);

  // Save current messages to the active conversation
  const persistCurrentConv = useCallback((msgs, convId) => {
    if (!convId || msgs.length === 0) return;
    const userId = session?.user?.id;
    const firstQuestion = msgs.find(message => message.role === 'user')?.content;
    const original = conversationsRef.current.find(item => item.id === convId);
    const conversation = {
      id: convId,
      title: original?.title || generateTitle(firstQuestion),
      messages: msgs,
      businessId: original ? original.businessId : activeBusinessId,
      date: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    };
    // Effects must not run inside a React state updater (StrictMode may replay it).
    setConversations(prev => {
      const existing = prev.find(c => c.id === convId);
      return existing
        ? prev.map(item => item.id === convId ? { ...item, messages: msgs } : item)
        : [conversation, ...prev];
    });
    if (userId) return saveConversation(conversation, userId).catch(error => {
      setPersistenceStatus('unavailable');
      setPersistenceMessage(error.message || 'Conversation history could not be saved.');
      throw error;
    });
  }, [activeBusinessId, session?.user?.id]);

  const handleSend = async (query) => {
    if (!query.trim() || isTyping || isUploading) return;
    if (useDocumentContext && !selectedDocumentIds.length) {
      setPersistenceMessage('Select an indexed source before asking a document question.');
      return;
    }
    if (useDocumentContext && !workflowRef.current) workflowRef.current = startWorkflow(undefined, analysisGoal);
    if (useDocumentContext) setSourcePickerOpen(false);

    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    captureEvent('chat_submitted', {
      has_active_business: Boolean(activeBusinessId),
      use_business_context: useBusinessContext && Boolean(activeBusinessId),
      use_document_context: useDocumentContext,
      history_count: Math.min(messages.length, 12),
      input_length: lengthBucket(query),
    });

    // Switch to home/chat view when sending a message
    setCurrentView('chat');

    const userMsg = { id: newUuid(), role: 'user', content: query, workflow: workflowRef.current };
    const answerId = newUuid();
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setInput('');
    setIsTyping(true);

    // Create a conversation ID if none exists
    if (!currentConvIdRef.current) {
      currentConvIdRef.current = newUuid();
      setActiveConvId(currentConvIdRef.current);
    }
    const requestConversationId = currentConvIdRef.current;
    const requestWorkflow = workflowRef.current;

    try {
      const history = messages
        .slice(-12)
        .map(message => ({
          role: message.role === 'ai' ? 'assistant' : message.role,
          content: String(message.content || '').slice(0, 6000),
        }))
        .filter(message => (message.role === 'user' || message.role === 'assistant') && message.content);
      const requestBody = JSON.stringify({
        query,
        conversation_id: requestConversationId,
        business_id: useBusinessContext || useDocumentContext ? activeBusinessId : null,
        use_business_context: useBusinessContext && Boolean(activeBusinessId),
        use_document_context: useDocumentContext,
        ...(useDocumentContext ? { document_ids: selectedDocumentIds, analysis_goal: analysisGoal } : {}),
        history,
      });
      const { data, usedStreaming } = await requestChatResponse({
        apiUrl,
        accessToken: session.access_token,
        requestBody,
        onRetry: () => {
          setIsRetrying(true);
          captureEvent('chat_retry');
        },
        onStreamUpdate: streamed => {
          if (currentConvIdRef.current !== requestConversationId) return;
          setMessages([...updatedMessages, {
            id: answerId,
            workflow: requestWorkflow,
            role: 'ai',
            content: streamed.answer,
            citations: streamed.citations || [],
            contextUsed: Array.isArray(streamed.context_used) ? streamed.context_used : null,
            grounding: streamed.grounding || 'general',
            agentType: streamed.agent_type || 'General Agent',
            schemaVersion: streamed.schema_version || 1,
            answerMode: streamed.answer_mode,
            evidenceStatus: streamed.evidence_status,
            assumptions: streamed.assumptions || [],
            missingInputs: streamed.missing_inputs || [],
            conflicts: streamed.conflicts || [],
            effectiveDate: streamed.effective_date,
            suggestedActions: streamed.suggested_actions || [],
          }]);
        },
      });
      
      const aiMsg = {
        id: answerId,
        workflow: requestWorkflow,
        role: 'ai',
        content: data.answer || 'No response received',
        citations: Array.isArray(data.citations) ? data.citations : [],
        contextUsed: Array.isArray(data.context_used) ? data.context_used : null,
        grounding: data.grounding || 'general',
        agentType: data.agent_type || 'General Agent',
        schemaVersion: data.schema_version || 1,
        answerMode: data.answer_mode,
        evidenceStatus: data.evidence_status,
        assumptions: data.assumptions || [],
        missingInputs: data.missing_inputs || [],
        conflicts: data.conflicts || [],
        effectiveDate: data.effective_date,
        suggestedActions: data.suggested_actions || [],
      };
      const finalMessages = [...updatedMessages, aiMsg];
      if (currentConvIdRef.current === requestConversationId) setMessages(finalMessages);
      // Persistence failures must not replace a successfully generated answer.
      await persistCurrentConv(finalMessages, requestConversationId)?.catch(() => {});
      if (aiMsg.citations.length) trackWorkflow(requestWorkflow, 'supported_answer_received', { citation_count: aiMsg.citations.length, suggestion_count: aiMsg.suggestedActions.length });
      captureEvent('chat_completed', {
        grounding: aiMsg.grounding,
        citation_count: aiMsg.citations.length,
        streamed: usedStreaming,
        duration: durationBucket((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt),
      });
      // Fire browser notification if page is hidden
      fireNotification('BizGuide', 'Your answer is ready!');
    } catch (error) {
      captureException(error, { source: 'chat_request' });
      captureEvent('chat_failed', { has_request_id: Boolean(error.requestId) });
      const requestId = error.requestId ? `\n\nReference: \`${error.requestId}\`` : '';
      const errMsg = {
        id: newUuid(),
        role: 'ai',
        content: `⚠️ ${userFacingChatError(error)}${requestId}`,
        retryQuery: query,
      };
      const finalMessages = [...updatedMessages, errMsg];
      if (currentConvIdRef.current === requestConversationId) setMessages(finalMessages);
      persistCurrentConv(finalMessages, requestConversationId)?.catch(() => {});
    } finally {
      setIsTyping(false);
      setIsRetrying(false);
    }
  };

  const submitAnswerFeedback = async (message, index, rating, reasonCode = null) => {
    const key = message.id || `${activeConvId || 'current'}:${index}`;
    if (feedbackState[key] === 'saving' || feedbackState[key] === 'saved') return;
    setFeedbackState(current => ({ ...current, [key]: 'saving' }));
    try {
      const evidenceIds = (message.citations || []).map(citation => citation.evidence_id).filter(Boolean);
      const response = await fetch(`${apiUrl}/api/answers/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          conversation_id: activeConvId || null,
          message_id: message.id || null,
          rating,
          reason_code: reasonCode,
          answer_status: message.evidenceStatus || 'general_guidance',
          evidence_ids: evidenceIds,
        }),
      });
      const data = await readApiResponse(response);
      if (!response.ok) throw new Error(data.detail || 'Feedback could not be saved.');
      setFeedbackState(current => ({ ...current, [key]: 'saved' }));
    } catch (error) {
      captureException(error, { source: 'answer_feedback' });
      setFeedbackState(current => ({ ...current, [key]: 'error' }));
    }
  };

  const createMinimalBusiness = async name => {
    const business = await saveBusiness({ name, type: 'Other', industryCode: 'other', industry: 'Other', status: 'Planning' }, session.user.id);
    setBusinesses(current => [...current.filter(item => item.id !== business.id), business]);
    captureEvent('business_created');
    return business;
  };

  const saveSuggestedAction = async (message, action, changes) => {
    try {
      await persistCurrentConv(messagesRef.current, currentConvIdRef.current);
      const response = await fetch(`${apiUrl}/api/workflow/tasks`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ ...changes, source_message_id: message.id, source_action_id: action.id }),
      });
      const data = await readApiResponse(response);
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'The action could not be saved. Your edits are preserved.');
      if (!data.already_exists) trackWorkflow(workflowRef.current, 'action_confirmed');
      return data;
    } catch (error) {
      trackWorkflow(workflowRef.current, 'action_save_failed');
      throw error;
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      captureEvent('upload_rejected', { reason: 'file_type' });
      setMessages(prev => [...prev, { role: 'ai', content: '⚠️ Please choose a PDF file.' }]);
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      captureEvent('upload_rejected', { reason: 'file_size', size: sizeBucket(file.size) });
      setMessages(prev => [...prev, { role: 'ai', content: '⚠️ This PDF is larger than the 50MB upload limit.' }]);
      return;
    }

    setCurrentView('chat');
    setIsUploading(true);
    if (!currentConvIdRef.current) {
      currentConvIdRef.current = newUuid();
      setActiveConvId(currentConvIdRef.current);
    }
    const uploadConversationId = currentConvIdRef.current;
    captureEvent('upload_started', { size: sizeBucket(file.size), has_active_business: Boolean(activeBusinessId) });
    const uploadMsg = { id: newUuid(), role: 'user', content: `📎 Uploading **${file.name}**…` };
    const baseMessages = [...messagesRef.current, uploadMsg];
    setMessages(baseMessages);

    const formData = new FormData();
    formData.append('file', file);
    if (activeBusinessId) formData.append('business_id', activeBusinessId);

    try {
      // Upload with Authorization token for user isolation
      const uploadUrl = `${apiUrl}/api/documents/upload`;
      const idempotencyKey = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const response = await fetch(uploadUrl, { 
        method: 'POST', 
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
          'X-Idempotency-Key': idempotencyKey,
        },
        body: formData 
      });
      const data = await readApiResponse(response);
      const resultMsg = response.ok
        ? { id: newUuid(), role: 'ai', content: `✅ **${data.status === 'indexed' ? 'Upload complete.' : 'Upload queued.'}** ${data.message}\n\n${data.status === 'indexed' ? 'You can now ask questions that use this document as context.' : 'Processing continues in the background. Open Source Library to monitor progress.'} Always verify important legal and tax decisions against the original source or a qualified professional.` }
        : (() => {
            const { detail, requestId } = getApiError(data, response, 'We could not process this PDF.');
            return { id: newUuid(), role: 'ai', content: `❌ **Upload failed:** ${detail}${requestId ? `\n\nReference: \`${requestId}\`` : ''}` };
          })();
      const finalMessages = [...baseMessages, resultMsg];
      if (currentConvIdRef.current === uploadConversationId) setMessages(current => [...current, resultMsg]);
      persistCurrentConv(finalMessages, uploadConversationId)?.catch(() => {});
      if (response.ok) {
        setSourceRevision(value => value + 1);
        setUseDocumentContext(true);
        setSourcePickerOpen(true);
        if (data.status === 'indexed') setSelectedDocumentIds([data.document_id]);
        captureEvent(data.status === 'indexed' ? 'upload_indexed' : 'upload_queued');
        fireNotification('BizGuide', data.status === 'indexed' ? `${file.name} uploaded and indexed successfully!` : `${file.name} is queued for processing.`);
      }
      else captureEvent('upload_failed', { status: response.status });
    } catch (error) {
      captureException(error, { source: 'chat_upload' });
      captureEvent('upload_failed', { reason: 'network' });
      const errMsg = { id: newUuid(), role: 'ai', content: '⚠️ Network error during upload. Please try again.' };
      if (currentConvIdRef.current === uploadConversationId) setMessages(current => [...current, errMsg]);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleNewChat = () => {
    workflowRef.current = null;
    setSelectedDocumentIds([]);
    chatContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    setMessages([]);
    setInput('');
    setUseBusinessContext(false);
    setUseDocumentContext(false);
    setIsRetrying(false);
    setFeedbackState({});
    currentConvIdRef.current = null;
    setActiveConvId(null);
    setCurrentView('chat');
    if (typeof window !== 'undefined' && !window.matchMedia('(max-width: 767px)').matches) {
      setSidebarCollapsed(false);
    }
  };

  const analyzeDocument = document => {
    handleNewChat();
    if (Object.hasOwn(document, 'business_id')) handleSelectBusiness(document.business_id, businesses.find(business => business.id === document.business_id));
    setSelectedDocumentIds([document.id]); setUseDocumentContext(true);
    setSourcePickerOpen(true);
    setInput(STARTER_PROMPTS[0].query); workflowRef.current = startWorkflow();
  };

  const handleSelectConversation = (convId) => {
    const conv = conversations.find(c => c.id === convId);
    if (conv) {
      workflowRef.current = [...(conv.messages || [])].reverse().find(message => message.workflow)?.workflow || null;
      setSelectedDocumentIds([]); setUseDocumentContext(false); setUseBusinessContext(false);
      setMessages(conv.messages || []);
      currentConvIdRef.current = convId;
      setActiveConvId(convId);
      setCurrentView('chat');
      if (typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches) {
        setSidebarCollapsed(true);
      }
    }
  };

  const handleDeleteConversation = (convId) => {
    const updated = conversations.filter(c => c.id !== convId);
    saveConversations(updated);
    deleteConversation(convId).catch(error => {
      setPersistenceStatus('unavailable');
      setPersistenceMessage(error.message || 'Conversation history could not be deleted.');
    });
    if (activeConvId === convId) {
      setMessages([]);
      currentConvIdRef.current = null;
      setActiveConvId(null);
    }
  };

  const handleClearAllHistory = () => {
    saveConversations([]);
    deleteAllConversations().catch(error => {
      setPersistenceStatus('unavailable');
      setPersistenceMessage(error.message || 'Conversation history could not be cleared.');
    });
    setMessages([]);
    currentConvIdRef.current = null;
    setActiveConvId(null);
  };

  const handleExportConversation = () => {
    if (!messages.length) return;
    const conversation = conversations.find(item => item.id === activeConvId);
    const title = conversation?.title || generateTitle(messages[0]?.content) || 'BizGuide conversation';
    const safeTitle = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'bizguide-conversation';
    const content = [
      `# ${title}`,
      '',
      `Exported from BizGuide AI on ${new Date().toLocaleString('en-IN')}.`,
      '',
      ...messages.flatMap(message => {
        const heading = message.role === 'ai' ? '## BizGuide AI' : '## You';
        const citations = message.role === 'ai' && message.citations?.length
          ? ['', '### Evidence', ...message.citations.map(citation => {
            const source = citation.title || citation.authority || citation.file_name || 'Source';
            const location = citation.page_number ? ` · page ${citation.page_number}` : '';
            return `- ${source}${location}: ${citation.snippet || 'Citation available.'}`;
          })]
          : [];
        return [heading, '', String(message.content || ''), ...citations, ''];
      }),
      '---',
      'Verify important legal and tax decisions against the original source and a qualified professional.',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeTitle}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    captureEvent('conversation_exported');
  };

  // Navigate to chat with a pre-filled query from other panels
  const handleAskQuestion = (query) => {
    setCurrentView('chat');
    setTimeout(() => handleSend(query), 100);
  };

  const handleSignOut = async () => {
    resetClientState();
    await supabase.auth.signOut();
  };

  const isMobile = useIsMobile();
  const [composerFocused, setComposerFocused] = useState(false);
  const [mobileContextOpen, setMobileContextOpen] = useState(false);
  const blurTimeoutRef = useRef(null);
  const activeConversationTitle = formatConversationTitle(
    conversations.find(conversation => conversation.id === activeConvId)?.title || (messages.length ? generateTitle(messages[0]?.content) : 'New question'),
    'New question',
  );
  const hideBottomNavOnMobile = isMobile && currentView === 'chat' && (messages.length > 0 || composerFocused);
  const mobileContextLabel = (() => {
    const parts = [];
    if (useBusinessContext && activeBusinessProfile?.name) parts.push(activeBusinessProfile.name);
    if (useDocumentContext) {
      parts.push(selectedDocumentIds.length ? `${selectedDocumentIds.length} doc${selectedDocumentIds.length === 1 ? '' : 's'}` : 'Docs');
    }
    return parts.length ? `Context: ${parts.join(' · ')}` : 'Context: None';
  })();

  useEffect(() => () => {
    if (blurTimeoutRef.current) window.clearTimeout(blurTimeoutRef.current);
  }, []);

  if (isAuthLoading) {
    return <div className="app-container" style={{ alignItems: 'center', justifyContent: 'center', color: 'white' }}>Loading...</div>;
  }

  if (!session || isPasswordRecovery) {
    return (
      <Suspense fallback={<PanelFallback />}>
        <Auth
          initialMode={initialAuthMode}
          recoveryMode={isPasswordRecovery}
          onRecoveryComplete={() => {
            setIsPasswordRecovery(false);
            window.history.replaceState({}, '', `${window.location.pathname}#workspace`);
          }}
        />
      </Suspense>
    );
  }

  return (
    <div className="app-container">
      <a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); document.getElementById('main-content')?.focus(); }}>Skip to main content</a>
      <Sidebar
        currentView={currentView}
        setCurrentView={setCurrentView}
        onNewChat={handleNewChat}
        conversations={conversations}
        onSelectConversation={handleSelectConversation}
        activeConversationId={activeConvId}
        onDeleteConversation={handleDeleteConversation}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(prev => !prev)}
        session={session}
        onSignOut={handleSignOut}
        businesses={businesses}
        activeBusinessId={activeBusinessId}
        activeBusinessProfile={activeBusinessProfile}
        onSelectBusiness={handleSelectBusiness}
        onManageBusinesses={() => setCurrentView('businesses')}
        hideBottomNav={hideBottomNavOnMobile}
      />

      <main id="main-content" className="main-content" tabIndex="-1">
        <WorkspaceHeader
          currentView={currentView}
          businesses={businesses}
          activeBusinessId={activeBusinessId}
          activeBusinessProfile={activeBusinessProfile}
          onSelectBusiness={handleSelectBusiness}
          onManageBusinesses={() => setCurrentView('businesses')}
          session={session}
          profile={userProfile}
          onNewChat={handleNewChat}
          canExportChat={currentView === 'chat' && messages.length > 0}
          onExportConversation={handleExportConversation}
        />
        {persistenceMessage && (
          <div className={`persistence-banner ${persistenceStatus === 'unavailable' ? 'error' : 'notice'}`} role={persistenceStatus === 'unavailable' ? 'alert' : 'status'}>
            <span>{persistenceMessage}</span>
            {persistenceStatus === 'unavailable' && messages.length > 0 && <button type="button" className="persistence-retry" onClick={() => persistCurrentConv(messages, currentConvIdRef.current)?.then(() => { setPersistenceStatus('ready'); setPersistenceMessage(''); }).catch(() => {})}>Retry save</button>}
          </div>
        )}
        <AnimatePresence mode="wait">
          {currentView === 'dashboard' ? (
            <motion.div key="dashboard" className="panel-view dashboard-view" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              <WorkspaceDashboard
                session={session}
                apiUrl={apiUrl}
                businesses={businesses}
                conversations={conversations}
                activeBusinessProfile={activeBusinessProfile}
                profile={userProfile}
                onNavigate={setCurrentView}
                onSelectConversation={handleSelectConversation}
                onNewChat={handleNewChat}
                activeBusinessId={activeBusinessId}
                onAnalyzeDocument={analyzeDocument}
                onSelectBusiness={handleSelectBusiness}
                onManageBusinesses={() => setCurrentView('businesses')}
              />
            </motion.div>
          ) : currentView === 'chat' ? (
            <motion.div
              key="chat"
              className={`home-view ${hideBottomNavOnMobile ? 'bottom-nav-hidden' : ''}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <div className="chat-workspace-header">
                <div className="chat-workspace-title">
                  <span className="chat-workspace-mark" aria-hidden="true"><img src="/brand/bizguide-ai-mark.svg" alt="" /></span>
                  <div>
                    <h1>{activeConversationTitle}</h1>
                  </div>
                </div>
                <div className="chat-workspace-actions">
                  {messages.length > 0 && <button type="button" className="btn-ghost chat-export-button" onClick={handleExportConversation}><Download size={14} aria-hidden="true" /> Export</button>}
                </div>
              </div>
              <div ref={chatContainerRef} className="chat-container">
                {messages.length === 0 ? (
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35 }}
                    className="chat-empty-state"
                  >
                    <span className="chat-empty-mark" aria-hidden="true"><img src="/brand/bizguide-ai-mark.svg" alt="" /></span>
                    <h2>From a document to a clear next step</h2>
                    <p>Choose a goal, select a source, and inspect the evidence behind your answer.</p>
                    <div className="chat-starter-prompts" aria-label="Starter questions">
                      {STARTER_PROMPTS.map(prompt => (
                        <motion.button
                          key={prompt.label}
                          type="button"
                          whileHover={{ y: -1 }}
                          whileTap={{ y: 0 }}
                          className="chat-starter-prompt"
                          onClick={() => { setAnalysisGoal(prompt.goal); setUseDocumentContext(true); setSourcePickerOpen(true); setInput(prompt.query); workflowRef.current = startWorkflow(undefined, prompt.goal); }}
                        >
                          <span>{prompt.label}</span>
                          <span aria-hidden="true">↗</span>
                        </motion.button>
                      ))}
                    </div>
                    <p className="chat-empty-disclaimer">Verify important legal and tax decisions against the original source and a qualified professional.</p>
                  </motion.div>
                ) : (
                  <div className="messages-list">
                    <AnimatePresence>
                      {messages.map((msg, idx) => (
                        <motion.div
                          key={msg.id || idx}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.3 }}
                          className={`message-bubble ${msg.role === 'user' ? 'message-user' : 'message-ai'}`}
                        >
                          {msg.role === 'ai' ? (
                            <>
                              <div className="ai-label">
                                <span className="ai-label-mark" aria-hidden="true"><img src="/brand/bizguide-ai-mark.svg" alt="" /></span>
                                BizGuide AI
                              </div>
                              <Suspense fallback={<div className="markdown-fallback">{msg.content}</div>}>
                                <MarkdownMessage content={msg.content} />
                              </Suspense>
                              {(msg.evidenceStatus || (Array.isArray(msg.contextUsed) && msg.contextUsed.length > 0)) && (
                                <div className="answer-meta-row">
                                  {msg.evidenceStatus && (() => {
                                    const formattedDate = msg.evidenceStatus === 'general_guidance'
                                      ? ''
                                      : formatEvidenceDate(msg.effectiveDate);
                                    return (
                                      <div
                                        className={`evidence-status status-${msg.evidenceStatus.replaceAll('_', '-')}`}
                                        role="status"
                                        title={evidenceStatusHelp(msg.evidenceStatus, formattedDate)}
                                      >
                                        {evidenceStatusLabel(msg.evidenceStatus)}
                                        {formattedDate && <span>· evaluated for {formattedDate}</span>}
                                      </div>
                                    );
                                  })()}
                                  {Array.isArray(msg.contextUsed) && msg.contextUsed.length > 0 && (
                                    <div className="answer-context" role="status">
                                      {`Context used: ${msg.contextUsed.map(context => context === 'business' ? 'business profile' : 'uploaded documents').join(' + ')}`}
                                    </div>
                                  )}
                                </div>
                              )}
                              {msg.missingInputs?.length > 0 && (
                                <div className="grounding-warning" role="status"><strong>Missing inputs:</strong> {msg.missingInputs.join(', ')}</div>
                              )}
                              {msg.conflicts?.length > 0 && (
                                <div className="workflow-alert" role="alert"><strong>Evidence conflict:</strong> {msg.conflicts.join(' ')}</div>
                              )}
                              {msg.citations?.length > 0 && (() => {
                                const { cited, other } = partitionCitations(msg);
                                const renderCitationItem = (entry) => {
                                  const { citation, index: citationIndex, number, hasSamePageDuplicate } = entry;
                                  return (
                                    <li key={`${citation.evidence_id || citation.document_id || citationIndex}-${citation.page_number || citationIndex}`} value={number}>
                                      <div className="citation-meta">
                                        {citation.url ? <a href={citation.url} target="_blank" rel="noreferrer">{citation.title || citation.authority || 'Official source'}</a> : <span>{citation.file_name || 'Uploaded document'}</span>}
                                        {citation.authority && citation.title !== citation.authority && <span> · {citation.authority}</span>}
                                        {citation.anchor && <span> · {citation.anchor}</span>}
                                        {citation.page_number && <span> · page {citation.page_number}</span>}
                                        {hasSamePageDuplicate && <span> · excerpt {number}</span>}
                                        {citation.unavailable && <span> · Historical reference: source unavailable</span>}
                                      </div>
                                      <details onToggle={event => { if (event.currentTarget.open) trackWorkflow(workflowRef.current, 'evidence_opened'); }}><summary>Inspect supporting passage</summary><CitationSnippet snippet={citation.snippet} /></details>
                                      {citation.last_checked_at && <div className="citation-freshness">Last checked {new Date(citation.last_checked_at).toLocaleDateString('en-IN')} · tier {citation.source_tier}</div>}
                                    </li>
                                  );
                                };
                                const summaryLabel = other.length
                                  ? `Sources · ${cited.length} cited · ${other.length} other excerpt${other.length === 1 ? '' : 's'}`
                                  : `Sources · ${cited.length} cited excerpt${cited.length === 1 ? '' : 's'}`;
                                return (
                                  <details className="citation-drawer" aria-label="Answer evidence">
                                    <summary className="citation-drawer-summary">{summaryLabel}</summary>
                                    <div className="citation-list">
                                      <div className="citation-heading">Sources from your documents (private evidence)</div>
                                      <ol>{cited.map(renderCitationItem)}</ol>
                                      {other.length > 0 && (
                                        <details className="citation-other-drawer">
                                          <summary>Other retrieved excerpts ({other.length})</summary>
                                          <ol>{other.map(renderCitationItem)}</ol>
                                        </details>
                                      )}
                                    </div>
                                  </details>
                                );
                              })()}
                              {msg.grounding === 'insufficient' && (
                                <p className="grounding-warning" role="status">
                                  Retrieved document context is missing source metadata. Treat this answer as unverified and check the original file.
                                </p>
                              )}
                              {msg.retryQuery && (
                                <button className="retry-message-button" onClick={() => handleSend(msg.retryQuery)}>
                                  Try again
                                </button>
                              )}
                              <ActionSuggestions actions={msg.suggestedActions} businesses={businesses} defaultBusinessId={activeBusinessId}
                                onCreateBusiness={createMinimalBusiness} onSave={(action, changes) => saveSuggestedAction(msg, action, changes)}
                                onOpenTask={task => { handleSelectBusiness(task.business_id, businesses.find(business => business.id === task.business_id)); setCurrentView('workflow'); }} />
                              <div className="answer-footer-row">
                                <p className="answer-disclaimer">{msg.answerMode === 'user_document_analysis' ? 'Private document evidence; verify legal specifics separately.' : 'General guidance. Verify legal and tax specifics before acting.'}</p>
                                {msg.evidenceStatus && (() => {
                                  const feedbackKey = msg.id || `${activeConvId || 'current'}:${idx}`;
                                  const feedbackStatus = feedbackState[feedbackKey];
                                  return (
                                    <div className="answer-feedback" aria-label="Answer feedback">
                                      <span>{feedbackStatus === 'saved' ? 'Feedback recorded' : feedbackStatus === 'error' ? 'Feedback could not be saved' : 'Useful?'}</span>
                                      <button type="button" className="btn-ghost" onClick={() => submitAnswerFeedback(msg, idx, 'helpful')} disabled={feedbackStatus === 'saving' || feedbackStatus === 'saved'}><ThumbsUp size={14} /> Helpful</button>
                                      <button type="button" className="btn-ghost" onClick={() => submitAnswerFeedback(msg, idx, 'report', 'incorrect')} disabled={feedbackStatus === 'saving' || feedbackStatus === 'saved'}><Flag size={14} /> Report</button>
                                    </div>
                                  );
                                })()}
                              </div>
                            </>
                          ) : (
                            <span>{msg.content}</span>
                          )}
                        </motion.div>
                      ))}

                      {(isTyping || isUploading) && (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="message-bubble message-ai"
                        >
                          <div className="ai-label"><span className="ai-label-mark ai-label-mark-pulsing" aria-hidden="true"><img src="/brand/bizguide-ai-mark.svg" alt="" /></span> BizGuide AI</div>
                          <div className="typing-indicator" role="status" aria-live="polite">
                            <motion.span animate={{ opacity: [0.4, 1, 0.4] }} transition={{ repeat: Infinity, duration: 1.2, delay: 0 }} className="typing-dot" />
                            <motion.span animate={{ opacity: [0.4, 1, 0.4] }} transition={{ repeat: Infinity, duration: 1.2, delay: 0.2 }} className="typing-dot" />
                            <motion.span animate={{ opacity: [0.4, 1, 0.4] }} transition={{ repeat: Infinity, duration: 1.2, delay: 0.4 }} className="typing-dot" />
                            <span className="typing-text">
                              {isUploading ? 'Processing document and creating embeddings…' : isRetrying ? 'Retrying the chat service…' : 'Preparing your response…'}
                            </span>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>

              {/* Input Area */}
              <div className="input-container">
                {isMobile ? (
                  <div className="mobile-context-bar">
                    <button
                      type="button"
                      className={`mobile-context-trigger ${useBusinessContext || useDocumentContext ? 'is-active' : ''}`}
                      aria-expanded={mobileContextOpen}
                      aria-haspopup="dialog"
                      onClick={() => setMobileContextOpen(open => !open)}
                    >
                      <SlidersHorizontal size={13} aria-hidden="true" />
                      <span>{mobileContextLabel}</span>
                    </button>
                    {mobileContextOpen && (
                      <div className="mobile-context-popover" role="dialog" aria-label="Answer context options">
                        <div className="mobile-context-popover-header">
                          <span>Include in answer</span>
                          <button type="button" className="icon-btn" aria-label="Close context options" onClick={() => setMobileContextOpen(false)}>
                            <X size={16} aria-hidden="true" />
                          </button>
                        </div>
                        <div className="composer-options" aria-label="Optional answer context">
                          <button
                            type="button"
                            className={`context-toggle ${useBusinessContext ? 'active' : ''}`}
                            aria-pressed={useBusinessContext}
                            disabled={!activeBusinessId || isTyping || isUploading}
                            title={activeBusinessId ? 'Use the selected business profile for this question' : 'Select a business to enable business context'}
                            onClick={() => setUseBusinessContext(current => !current)}
                          >
                            <Building2 size={14} aria-hidden="true" />
                            <span>Business</span>
                          </button>
                          <button
                            type="button"
                            className={`context-toggle ${useDocumentContext ? 'active' : ''}`}
                            aria-pressed={useDocumentContext}
                            disabled={isTyping || isUploading}
                            onClick={() => setUseDocumentContext(current => !current)}
                          >
                            <Paperclip size={14} aria-hidden="true" />
                            <span>Documents</span>
                          </button>
                        </div>
                        {useDocumentContext && (
                          <>
                            <div className="analysis-goals" aria-label="Analysis goal">
                              {STARTER_PROMPTS.map(prompt => (
                                <button type="button" className="workflow-secondary" key={prompt.goal} aria-pressed={analysisGoal === prompt.goal} onClick={() => setAnalysisGoal(prompt.goal)}>
                                  {prompt.label}
                                </button>
                              ))}
                            </div>
                            <DocumentPicker apiUrl={apiUrl} accessToken={session.access_token} businessId={activeBusinessId} selectedIds={selectedDocumentIds} onChange={setSelectedDocumentIds} refreshKey={sourceRevision} disabled={isTyping || isUploading} />
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    {useDocumentContext && <details className="document-context-panel" open={sourcePickerOpen} onToggle={event => setSourcePickerOpen(event.currentTarget.open)}>
                      <summary>{selectedDocumentIds.length} selected source{selectedDocumentIds.length === 1 ? '' : 's'} · review or change</summary>
                      <div className="analysis-goals" aria-label="Analysis goal">{STARTER_PROMPTS.map(prompt => <button type="button" className="workflow-secondary" key={prompt.goal} aria-pressed={analysisGoal === prompt.goal} onClick={() => setAnalysisGoal(prompt.goal)}>{prompt.label}</button>)}</div>
                      <DocumentPicker apiUrl={apiUrl} accessToken={session.access_token} businessId={activeBusinessId} selectedIds={selectedDocumentIds} onChange={setSelectedDocumentIds} refreshKey={sourceRevision} disabled={isTyping || isUploading} />
                    </details>}
                    <div className="composer-context">
                        <div className="composer-options" aria-label="Optional answer context">
                          <span className="composer-options-label">Include</span>
                          <button
                            type="button"
                            className={`context-toggle ${useBusinessContext ? 'active' : ''}`}
                            aria-pressed={useBusinessContext}
                            disabled={!activeBusinessId || isTyping || isUploading}
                            title={activeBusinessId ? 'Use the selected business profile for this question' : 'Select a business to enable business context'}
                            onClick={() => setUseBusinessContext(current => !current)}
                          >
                            <Building2 size={14} aria-hidden="true" />
                            <span>Business</span>
                          </button>
                          <button
                            type="button"
                            className={`context-toggle ${useDocumentContext ? 'active' : ''}`}
                            aria-pressed={useDocumentContext}
                            disabled={isTyping || isUploading}
                            title="Use relevant uploaded documents for this question"
                            onClick={() => { setSourcePickerOpen(true); setUseDocumentContext(current => !current); }}
                          >
                            <Paperclip size={14} aria-hidden="true" />
                            <span>Documents</span>
                          </button>
                        </div>
                      </div>
                  </>
                )}
                <div className="chat-input-wrapper">
                  <button
                    className="upload-button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading || isTyping}
                    title="Upload PDF Document"
                    aria-label="Upload PDF document"
                  >
                    <Paperclip size={20} />
                  </button>
                  <input
                    type="file"
                    accept=".pdf"
                    style={{ display: 'none' }}
                    ref={fileInputRef}
                    onChange={handleFileUpload}
                  />
                  <textarea
                    ref={chatInputRef}
                    rows="1"
                    className="chat-input"
                    aria-label="Ask BizGuide a question"
                    placeholder="Ask a question…"
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onFocus={() => {
                      if (blurTimeoutRef.current) window.clearTimeout(blurTimeoutRef.current);
                      setComposerFocused(true);
                    }}
                    onBlur={() => {
                      blurTimeoutRef.current = window.setTimeout(() => setComposerFocused(false), 180);
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.shiftKey && input.trim() && !isTyping && !isUploading) {
                        e.preventDefault();
                        setMobileContextOpen(false);
                        handleSend(input);
                      }
                    }}
                    disabled={isUploading || isTyping}
                  />
                  <motion.button
                    whileHover={input.trim() && !isTyping && !isUploading ? { y: -1 } : {}}
                    whileTap={input.trim() && !isTyping && !isUploading ? { y: 0 } : {}}
                    className="send-button"
                    onClick={() => { setMobileContextOpen(false); handleSend(input); }}
                    disabled={!input.trim() || isTyping || isUploading}
                    aria-label="Send message"
                  >
                    <Send size={20} />
                  </motion.button>
                </div>
              </div>
            </motion.div>
          ) : currentView === 'history' ? (
            <motion.div key="history" className="panel-view" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
              <ConversationHistory
                conversations={conversations}
                onSelectConversation={handleSelectConversation}
                onDeleteConversation={handleDeleteConversation}
                onClearHistory={handleClearAllHistory}
                onNewChat={handleNewChat}
              />
            </motion.div>
          ) : currentView === 'businesses' ? (
            <motion.div key="businesses" className="panel-view" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
              <Suspense fallback={<PanelFallback />}>
                <MyBusinesses
                  session={session}
                  businesses={businesses}
                  onBusinessesChange={handleBusinessesChange}
                  onAskQuestion={handleAskQuestion}
                  activeBusinessId={activeBusinessId}
                  onSelectBusiness={handleSelectBusiness}
                />
              </Suspense>
            </motion.div>
          ) : currentView === 'upload' ? (
            <motion.div key="upload" className="panel-view" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
              <Suspense fallback={<PanelFallback />}>
                <UploadDocuments session={session} apiUrl={apiUrl} businessId={activeBusinessId} onAnalyzeDocument={analyzeDocument} />
              </Suspense>
            </motion.div>
          ) : currentView === 'workflow' ? (
            <motion.div key="workflow" className="panel-view" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
              <Suspense fallback={<PanelFallback />}>
                <ActionPlan
                  session={session}
                  apiUrl={apiUrl}
                  businesses={businesses}
                  activeBusinessId={activeBusinessId}
                  onGoToBusinesses={() => setCurrentView('businesses')}
                  onNavigate={setCurrentView}
                  onOpenConversation={handleSelectConversation}
                />
              </Suspense>
            </motion.div>
          ) : currentView === 'settings' ? (
            <motion.div key="settings" className="panel-view" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
              <Suspense fallback={<PanelFallback />}>
                <Settings
                  session={session}
                  onProfileSaved={handleProfileSaved}
                  onClearHistory={handleClearAllHistory}
                  onApiUrlChange={setApiUrl}
                  currentApiUrl={apiUrl}
                />
              </Suspense>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </main>
    </div>
  );
}

export default App;
