import React from 'react';
import {
  ArrowUpRight,
  CircleUserRound,
  Download,
  Plus,
  Sparkles,
} from 'lucide-react';
import Logo from './Logo';
import WorkspaceSwitcher from './WorkspaceSwitcher';

const VIEW_LABELS = {
  dashboard: 'Workspace overview',
  chat: 'Ask BizGuide',
  businesses: 'Business profiles',
  upload: 'Source library',
  workflow: 'Action plan',
  history: 'Conversation history',
  settings: 'Workspace settings',
};

function displayName(session, profile) {
  const metadata = session?.user?.user_metadata || {};
  return profile?.name?.trim() || metadata.full_name || metadata.name || session?.user?.email?.split('@')[0] || 'there';
}

function initials(session, profile) {
  const name = displayName(session, profile);
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0])
    .join('')
    .toUpperCase() || 'B';
}

const WorkspaceHeader = ({
  currentView,
  businesses = [],
  activeBusinessId = null,
  activeBusinessProfile,
  onSelectBusiness,
  onManageBusinesses,
  session,
  profile,
  onNewChat,
  canExportChat = false,
  onExportConversation,
}) => {
  return (
    <header className="workspace-header">
      <div className="workspace-header-brand">
        <Logo size={34} showText tone="light" compact />
        <span className="workspace-header-divider" aria-hidden="true" />
        <div className="workspace-header-page">
          <span className="workspace-header-eyebrow">{VIEW_LABELS[currentView] || 'BizGuide workspace'}</span>
        </div>
      </div>

      <div className="workspace-header-actions">
        <WorkspaceSwitcher
          businesses={businesses}
          activeBusinessId={activeBusinessId}
          activeBusinessProfile={activeBusinessProfile}
          onSelectBusiness={onSelectBusiness}
          onManageBusinesses={onManageBusinesses}
          variant="header"
        />

        <div className="workspace-header-user" title={session?.user?.email || undefined}>
          <span className="workspace-header-avatar" aria-hidden="true">{initials(session, profile)}</span>
          <span className="workspace-header-user-copy">
            <strong>{displayName(session, profile)}</strong>
            <small>{session?.user?.email || 'Signed-in workspace'}</small>
          </span>
          <CircleUserRound size={16} aria-hidden="true" />
        </div>

        {canExportChat && onExportConversation && (
          <button
            type="button"
            className="workspace-header-export-mobile"
            onClick={onExportConversation}
            aria-label="Export conversation"
            title="Export conversation"
          >
            <Download size={18} aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          className="workspace-header-new"
          onClick={onNewChat}
          aria-label="New question"
          title="New question"
        >
          <Sparkles size={15} className="workspace-header-new-desktop-icon" aria-hidden="true" />
          <Plus size={19} className="workspace-header-new-mobile-icon" aria-hidden="true" />
          <span>New question</span>
          <ArrowUpRight size={14} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
};

export default WorkspaceHeader;
