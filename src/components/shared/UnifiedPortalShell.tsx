import { useState, type ReactNode } from 'react';
import { LucideIcon, type IconName } from './LucideIcon';
import './unified-portal-shell.css';

export interface UnifiedNavItem {
  id: string;
  label: string;
  icon: IconName;
  badge?: number;
}

export function UnifiedPortalShell({
  portalTitle,
  portalSubtitle,
  userName,
  userSubtext,
  navItems,
  activeNavId,
  onSelectNav,
  topbarTitle,
  topbarSubtitle,
  topbarActions,
  onSignOut,
  children,
}: {
  portalTitle: string;
  portalSubtitle: string;
  userName: string;
  userSubtext?: string;
  navItems: UnifiedNavItem[];
  activeNavId: string;
  onSelectNav: (id: string) => void;
  topbarTitle: string;
  topbarSubtitle?: string;
  topbarActions?: ReactNode;
  onSignOut: () => void;
  children: ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="ups-shell">
      <div
        className={`ups-backdrop ${drawerOpen ? 'is-open' : ''}`}
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />

      <aside className={`ups-sidebar ${drawerOpen ? 'is-open' : ''}`} aria-label={portalTitle}>
        <div className="ups-brand">
          <img src="/farmgo-logo.png" alt="FARMGO" />
          <div className="ups-brand-text">
            <strong>{portalTitle}</strong>
            <small>{portalSubtitle}</small>
          </div>
        </div>

        <div className="ups-profile-box">
          <span className="ups-avatar" aria-hidden="true">
            {(userName.trim()[0] || 'F').toUpperCase()}
          </span>
          <div className="ups-profile-meta">
            <strong title={userName}>{userName}</strong>
            {userSubtext && <small title={userSubtext}>{userSubtext}</small>}
          </div>
        </div>

        <nav className="ups-nav">
          {navItems.map(item => (
            <button
              key={item.id}
              type="button"
              className={`ups-nav-item ${activeNavId === item.id ? 'is-active' : ''}`}
              onClick={() => {
                onSelectNav(item.id);
                setDrawerOpen(false);
              }}
            >
              <span className="ups-nav-item-left">
                <LucideIcon name={item.icon} size={16} />
                <span>{item.label}</span>
              </span>
              {typeof item.badge === 'number' && (
                <span className="ups-nav-badge">{item.badge}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="ups-sidebar-footer">
          <button type="button" className="ups-signout-btn" onClick={onSignOut}>
            <LucideIcon name="logOut" size={15} /> Đăng xuất
          </button>
        </div>
      </aside>

      <div className="ups-workspace">
        <header className="ups-topbar">
          <div className="ups-topbar-left">
            <button
              type="button"
              className="ups-menu-btn"
              onClick={() => setDrawerOpen(v => !v)}
              aria-label="Mở menu điều hướng"
            >
              <LucideIcon name={drawerOpen ? 'x' : 'clipboardList'} size={18} />
            </button>
            <div className="ups-topbar-title">
              <h1>{topbarTitle}</h1>
              {topbarSubtitle && <p>{topbarSubtitle}</p>}
            </div>
          </div>

          {topbarActions && <div className="ups-topbar-right">{topbarActions}</div>}
        </header>

        <main className="ups-main">{children}</main>
      </div>
    </div>
  );
}
