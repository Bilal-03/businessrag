import React, { useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LayoutDashboard, Folder, UploadCloud, ClipboardCheck, Settings, Plus, MessageSquare, Trash2, Menu, X, LogOut, History } from 'lucide-react';
import Logo from './Logo';
import WorkspaceSwitcher from './WorkspaceSwitcher';
import { formatConversationTitle } from '../lib/formatTitle';
import { useIsMobile } from '../lib/useIsMobile';

const NAV_ITEMS = [
  { id: 'dashboard',  label: 'Dashboard',            shortLabel: 'Home',     icon: LayoutDashboard },
  { id: 'chat',       label: 'Ask BizGuide',          shortLabel: 'Chat',     icon: MessageSquare },
  { id: 'businesses', label: 'Businesses',            shortLabel: 'Business', icon: Folder },
  { id: 'upload',     label: 'Source Library',        shortLabel: 'Sources',  icon: UploadCloud },
  { id: 'workflow',   label: 'Action Plan',           shortLabel: 'Actions',  icon: ClipboardCheck },
  { id: 'history',    label: 'Conversation History',  shortLabel: 'History',  icon: History },
];

const MOBILE_NAV_ITEMS = NAV_ITEMS.filter(item => ['dashboard', 'chat', 'upload', 'workflow'].includes(item.id));

const Sidebar = ({
  currentView,
  setCurrentView,
  onNewChat,
  conversations,
  onSelectConversation,
  activeConversationId,
  onDeleteConversation,
  collapsed,
  onToggleCollapse,
  session,
  onSignOut,
  businesses = [],
  activeBusinessId = null,
  activeBusinessProfile,
  onSelectBusiness,
  onManageBusinesses,
  hideBottomNav = false,
}) => {
  const isMobileViewport = useIsMobile();
  const navItems = NAV_ITEMS;
  const maxRecent = isMobileViewport ? 5 : 8;
  const allConvos = conversations || [];
  const recentConvos = allConvos.slice(0, maxRecent);
  const conversationActivationRef = useRef(false);
  const isMobile = () => window.matchMedia('(max-width: 767px)').matches;
  const navigate = (view) => {
    setCurrentView(view);
    if (isMobile() && !collapsed) onToggleCollapse();
  };
  const startNewChat = () => {
    onNewChat();
    if (isMobile() && !collapsed) onToggleCollapse();
  };
  const selectConversation = (convId) => {
    if (conversationActivationRef.current) return;
    conversationActivationRef.current = true;
    onSelectConversation(convId);
    window.setTimeout(() => { conversationActivationRef.current = false; }, 0);
  };

  return (
    <>
      {!collapsed ? (
        <>
          <button className="sidebar-backdrop" type="button" onClick={onToggleCollapse} aria-label="Close navigation" />
          <aside className="sidebar" aria-label="Workspace navigation">
            {/* Logo */}
            <div className="sidebar-logo">
              <Logo size={36} showText={!collapsed} tone="light" compact />
              <button className="sidebar-collapse-btn" onClick={onToggleCollapse} title="Collapse sidebar" aria-label="Collapse sidebar" aria-expanded="true">
                <X size={18} />
              </button>
            </div>

            {isMobileViewport && typeof onSelectBusiness === 'function' && (
              <WorkspaceSwitcher
                businesses={businesses}
                activeBusinessId={activeBusinessId}
                activeBusinessProfile={activeBusinessProfile}
                onSelectBusiness={(businessId, business) => {
                  onSelectBusiness(businessId, business);
                }}
                onManageBusinesses={() => {
                  onManageBusinesses?.();
                  if (!collapsed) onToggleCollapse();
                }}
                variant="drawer"
              />
            )}

            {/* New chat button */}
            <motion.button
              whileHover={{ x: 2 }}
              whileTap={{ x: 0 }}
              className="new-chat-btn"
              onClick={startNewChat}
            >
              <Plus size={18} />
              <span>New question</span>
            </motion.button>

            {/* Main Nav */}
            <nav className="sidebar-nav" aria-label="Primary navigation">
              {navItems.map(item => (
                <motion.button
                  key={item.id}
                  whileHover={{ x: 2 }}
                  whileTap={{ x: 0 }}
                  className={`nav-item ${currentView === item.id ? 'active' : ''}`}
                  onClick={() => navigate(item.id)}
                  aria-current={currentView === item.id ? 'page' : undefined}
                >
                  <item.icon size={19} />
                  <span>{item.label}</span>
                  {currentView === item.id && (
                    <motion.div layoutId="active-indicator" className="nav-active-indicator" />
                  )}
                </motion.button>
              ))}
            </nav>

            {/* Recent Conversations */}
            <div className="sidebar-section">
                <div className="sidebar-section-label">
                  <span>Recent Conversations</span>
                  {recentConvos.length > 0 && <span className="sidebar-section-count">{recentConvos.length}</span>}
                </div>
                {recentConvos.length === 0 ? (
                  <div className="sidebar-empty-state">Your saved questions will appear here.</div>
                ) : (
                <div className="conversation-list">
                  <AnimatePresence>
                    {recentConvos.map(conv => (
                      <motion.div
                        key={conv.id}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -10 }}
                        className={`conversation-item ${activeConversationId === conv.id ? 'active-conv' : ''}`}
                      >
                        <button
                          type="button"
                          className="conversation-select-btn"
                          aria-label={`Open conversation ${formatConversationTitle(conv.title, 'Untitled')}`}
                          aria-current={activeConversationId === conv.id ? 'page' : undefined}
                          onPointerUp={e => {
                            if (e.button === 0) selectConversation(conv.id);
                          }}
                          onClick={() => selectConversation(conv.id)}
                        >
                          <MessageSquare size={14} className="conv-icon" />
                          <span className="conv-title">{formatConversationTitle(conv.title, 'Untitled')}</span>
                        </button>
                        <button
                          type="button"
                          className="conv-delete-btn"
                          onClick={e => { e.stopPropagation(); onDeleteConversation(conv.id); }}
                          title="Delete conversation"
                          aria-label={`Delete conversation ${formatConversationTitle(conv.title, 'Untitled')}`}
                        >
                          <Trash2 size={isMobileViewport ? 15 : 12} />
                        </button>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                  {isMobileViewport && allConvos.length > maxRecent && (
                    <button
                      type="button"
                      className="sidebar-view-all-btn"
                      onClick={() => navigate('history')}
                    >
                      View all history ({allConvos.length})
                    </button>
                  )}
                </div>
                )}
            </div>

            {/* Settings + Sign Out at bottom */}
            <div className="sidebar-bottom">
              <motion.button
                whileHover={{ x: 2 }}
                whileTap={{ x: 0 }}
                className={`nav-item ${currentView === 'settings' ? 'active' : ''}`}
                onClick={() => navigate('settings')}
                aria-current={currentView === 'settings' ? 'page' : undefined}
              >
                <Settings size={19} />
                <span>Settings</span>
                {currentView === 'settings' && (
                  <motion.div layoutId="active-indicator" className="nav-active-indicator" />
                )}
              </motion.button>
              {session && (
                <motion.button
                  whileHover={{ x: 2 }}
                  whileTap={{ x: 0 }}
                  className="nav-item sign-out-item"
                  onClick={onSignOut}
                  title={`Sign out ${session.user?.email || ''}`}
                  aria-label={`Sign out ${session.user?.email || ''}`}
                >
                  <LogOut size={19} />
                  <span>Sign Out</span>
                </motion.button>
              )}
            </div>
          </aside>
        </>
      ) : (
        <>
          <button className="mobile-menu-button" onClick={onToggleCollapse} title="Open navigation" aria-label="Open navigation">
            <Menu size={22} />
          </button>

        <div className="sidebar-icon-strip">
          <button className="sidebar-collapse-btn" onClick={onToggleCollapse} title="Expand sidebar" aria-label="Expand sidebar" aria-expanded="false">
            <Menu size={20} />
          </button>
          <div className="mobile-sidebar-logo"><Logo size={32} showText={false} tone="dark" /></div>
          <div style={{ flex: 1 }} />
          {navItems.map(item => (
            <button
              key={item.id}
              className={`icon-strip-btn ${currentView === item.id ? 'active' : ''}`}
              onClick={() => {
                setCurrentView(item.id);
                if (!isMobile()) onToggleCollapse();
              }}
              title={item.label}
              aria-label={item.label}
              aria-current={currentView === item.id ? 'page' : undefined}
            >
              <item.icon size={20} />
            </button>
          ))}
          <button
            className={`icon-strip-btn ${currentView === 'settings' ? 'active' : ''}`}
            onClick={() => {
              setCurrentView('settings');
              if (!isMobile()) onToggleCollapse();
            }}
            title="Settings"
            aria-label="Settings"
            aria-current={currentView === 'settings' ? 'page' : undefined}
          >
            <Settings size={20} />
          </button>
        </div>
        </>
      )}
      <nav
        className={`mobile-bottom-nav ${!collapsed ? 'drawer-open' : ''} ${hideBottomNav ? 'is-hidden' : ''}`}
        aria-label="Mobile navigation"
        aria-hidden={hideBottomNav || !collapsed ? true : undefined}
      >
        {MOBILE_NAV_ITEMS.map(item => (
          <button
            key={item.id}
            type="button"
            tabIndex={hideBottomNav || !collapsed ? -1 : undefined}
            className={currentView === item.id ? 'active' : ''}
            onClick={() => navigate(item.id)}
            aria-current={currentView === item.id ? 'page' : undefined}
            aria-label={item.label}
          >
            <item.icon size={19} />
            <span>{item.shortLabel}</span>
          </button>
        ))}
      </nav>
    </>
  );
};

export default Sidebar;
