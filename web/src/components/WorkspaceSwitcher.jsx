import React, { useEffect, useId, useRef, useState } from 'react';
import { Building2, Check, ChevronDown, Folder } from 'lucide-react';

const WorkspaceSwitcher = ({
  businesses = [],
  activeBusinessId = null,
  activeBusinessProfile,
  onSelectBusiness,
  onManageBusinesses,
  variant = 'header',
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const switcherRef = useRef(null);
  const triggerRef = useRef(null);
  const menuId = useId();

  const resolvedActive = activeBusinessProfile || businesses.find((item) => item.id === activeBusinessId) || null;
  const activeLabel = resolvedActive?.name || 'Personal workspace';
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

  const wrapperClass =
    variant === 'drawer'
      ? 'workspace-switcher workspace-switcher-drawer'
      : variant === 'inline'
        ? 'workspace-switcher workspace-switcher-inline'
        : 'workspace-switcher';

  const triggerClass =
    variant === 'header'
      ? `workspace-header-context workspace-switcher-trigger ${menuOpen ? 'open' : ''}`
      : `workspace-switcher-trigger workspace-switcher-trigger-${variant} ${menuOpen ? 'open' : ''}`;

  return (
    <div className={wrapperClass} ref={switcherRef}>
      {canSwitch ? (
        <button
          ref={triggerRef}
          type="button"
          className={triggerClass}
          title={`Switch workspace (${activeLabel})`}
          aria-label={`Switch workspace, currently ${activeLabel}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-controls={menuOpen ? menuId : undefined}
          onClick={() => setMenuOpen((open) => !open)}
          onKeyDown={handleTriggerKeyDown}
        >
          <span className="workspace-header-status-dot" aria-hidden="true" />
          <Building2 size={14} aria-hidden="true" />
          <span className="workspace-switcher-label">{activeLabel}</span>
          <ChevronDown size={14} className="workspace-switcher-chevron" aria-hidden="true" />
        </button>
      ) : (
        <div className={variant === 'header' ? 'workspace-header-context' : `workspace-switcher-static workspace-switcher-trigger-${variant}`} title={activeLabel}>
          <span className="workspace-header-status-dot" aria-hidden="true" />
          <Building2 size={14} aria-hidden="true" />
          <span>{activeLabel}</span>
        </div>
      )}

      {menuOpen && (
        <div
          id={menuId}
          className={`workspace-switcher-menu workspace-switcher-menu-${variant}`}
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
                {businesses.map((business) => {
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
  );
};

export default WorkspaceSwitcher;
