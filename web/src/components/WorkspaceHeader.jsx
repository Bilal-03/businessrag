import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  Check,
  ChevronDown,
  CircleUserRound,
  Folder,
  Sparkles,
} from 'lucide-react';
import Logo from './Logo';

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
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const switcherRef = useRef(null);
  const triggerRef = useRef(null);

  const activeLabel = activeBusinessProfile?.name || 'Personal workspace';
  const canSwitch = typeof onSelectBusiness === 'function';

  useEffect(() => {
    if (!menuOpen) return undefined;
    const handlePointerDown = (event) => {
      if (switcherRef.current && !switcherRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleChoose = (businessId, business = null) => {
    onSelectBusiness?.(businessId, business);
    setMenuOpen(false);
    triggerRef.current?.focus();
  };

  const handleManage = () => {
    setMenuOpen(false);
    onManageBusinesses?.();
  };

  const handleMenuKeyDown = (event) => {
    const items = [...(switcherRef.current?.querySelectorAll('[role="menuitemradio"], [role="menuitem"]') || [])];
    if (!items.length) return;
    const currentIndex = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(currentIndex + 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const handleTriggerKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setMenuOpen(true);
      window.requestAnimationFrame(() => {
        switcherRef.current?.querySelector('[role="menuitemradio"]')?.focus();
      });
    }
  };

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
        <div className="workspace-switcher" ref={switcherRef}>
          {canSwitch ? (
            <button
              ref={triggerRef}
              type="button"
              className={`workspace-header-context workspace-switcher-trigger ${menuOpen ? 'open' : ''}`}
              title={`Switch workspace (${activeLabel})`}
              aria-label={`Switch workspace, currently ${activeLabel}`}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-controls={menuOpen ? 'workspace-switcher-menu' : undefined}
              onClick={() => setMenuOpen(open => !open)}
              onKeyDown={handleTriggerKeyDown}
            >
              <span className="workspace-header-status-dot" aria-hidden="true" />
              <Building2 size={14} aria-hidden="true" />
              <span className="workspace-switcher-label">{activeLabel}</span>
              <ChevronDown size={14} className="workspace-switcher-chevron" aria-hidden="true" />
            </button>
          ) : (
            <div className="workspace-header-context" title={activeLabel}>
              <span className="workspace-header-status-dot" aria-hidden="true" />
              <Building2 size={14} aria-hidden="true" />
              <span>{activeLabel}</span>
            </div>
          )}

          {menuOpen && (
            <div
              id="workspace-switcher-menu"
              className="workspace-switcher-menu"
              role="menu"
              aria-label="Switch workspace"
              onKeyDown={handleMenuKeyDown}
            >
              <div className="workspace-switcher-section-label">Workspace</div>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={!activeBusinessId}
                className={`workspace-switcher-option ${!activeBusinessId ? 'active' : ''}`}
                onClick={() => handleChoose(null, null)}
              >
                <span className="workspace-switcher-option-copy">
                  <strong>Personal workspace</strong>
                  <small>No business profile attached</small>
                </span>
                {!activeBusinessId && <Check size={15} className="workspace-switcher-check" aria-hidden="true" />}
              </button>

              {businesses.length > 0 && (
                <>
                  <div className="workspace-switcher-divider" role="separator" />
                  <div className="workspace-switcher-section-label">Businesses</div>
                  <div className="workspace-switcher-list">
                    {businesses.map(business => {
                      const selected = activeBusinessId === business.id;
                      const meta = [business.type, business.state].filter(Boolean).join(' · ');
                      return (
                        <button
                          key={business.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={selected}
                          className={`workspace-switcher-option ${selected ? 'active' : ''}`}
                          onClick={() => handleChoose(business.id, business)}
                        >
                          <span className="workspace-switcher-option-copy">
                            <strong>{business.name}</strong>
                            {meta && <small>{meta}</small>}
                          </span>
                          {selected && <Check size={15} className="workspace-switcher-check" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {onManageBusinesses && (
                <>
                  <div className="workspace-switcher-divider" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    className="workspace-switcher-manage"
                    onClick={handleManage}
                  >
                    <Folder size={14} aria-hidden="true" />
                    <span>Manage businesses</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="workspace-header-user" title={session?.user?.email || undefined}>
          <span className="workspace-header-avatar" aria-hidden="true">{initials(session, profile)}</span>
          <span className="workspace-header-user-copy">
            <strong>{displayName(session, profile)}</strong>
            <small>{session?.user?.email || 'Signed-in workspace'}</small>
          </span>
          <CircleUserRound size={16} aria-hidden="true" />
        </div>
        <button type="button" className="workspace-header-new" onClick={onNewChat}>
          <Sparkles size={15} aria-hidden="true" />
          <span>New question</span>
          <ArrowUpRight size={14} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
};

export default WorkspaceHeader;
