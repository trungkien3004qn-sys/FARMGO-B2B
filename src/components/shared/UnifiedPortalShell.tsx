import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { LucideIcon, type IconName } from './LucideIcon';
import './unified-portal-shell.css';

export interface UnifiedNavItem {
  id: string;
  label: string;
  icon: IconName;
  badge?: number;
}

const MOBILE_QUERY = '(max-width: 960px)';
const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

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
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(MOBILE_QUERY).matches : false
  );
  const sidebarId = useId();
  const sidebarRef = useRef<HTMLElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia(MOBILE_QUERY);
    const onChange = (e: MediaQueryListEvent) => {
      setIsMobile(e.matches);
      if (!e.matches) setDrawerOpen(false);
    };
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const isDrawerHidden = isMobile && !drawerOpen;

  useEffect(() => {
    const el = sidebarRef.current;
    if (!el) return;
    el.inert = isDrawerHidden;
  }, [isDrawerHidden]);

  const closeDrawer = useCallback((returnFocus = false) => {
    setDrawerOpen(false);
    if (returnFocus) {
      window.requestAnimationFrame(() => menuBtnRef.current?.focus());
    }
  }, []);

  useEffect(() => {
    if (!isMobile || !drawerOpen) return;
    const el = sidebarRef.current;
    if (!el) return;
    const focusables = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
    focusables[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeDrawer(true);
        return;
      }
      if (event.key === 'Tab' && focusables.length > 0) {
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isMobile, drawerOpen, closeDrawer]);

  return (
    <div className="ups-shell">
      <div
        className={`ups-backdrop ${drawerOpen ? 'is-open' : ''}`}
        onClick={() => closeDrawer(true)}
        aria-hidden="true"
      />

      <aside
        ref={sidebarRef}
        id={sidebarId}
        className={`ups-sidebar ${drawerOpen ? 'is-open' : ''}`}
        aria-label={portalTitle}
        aria-hidden={isDrawerHidden ? 'true' : undefined}
        role={isMobile && drawerOpen ? 'dialog' : undefined}
        aria-modal={isMobile && drawerOpen ? 'true' : undefined}
      >
        <div className="ups-brand">
          <img src="/farmgo-logo.png" alt="FARMGO" width={36} height={36} />
          <div className="ups-brand-text">
            <strong>{portalTitle}</strong>
            <small>{portalSubtitle}</small>
          </div>
          {isMobile && (
            <button
              type="button"
              className="ups-drawer-close"
              onClick={() => closeDrawer(true)}
              aria-label="Đóng menu điều hướng"
            >
              <LucideIcon name="x" size={18} />
            </button>
          )}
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
                closeDrawer(false);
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
          <div className="ups-demo-pill" role="note">
            Chế độ demo: dữ liệu &amp; giao dịch giả lập
          </div>
          <button type="button" className="ups-signout-btn" onClick={onSignOut}>
            <LucideIcon name="logOut" size={15} /> Đăng xuất
          </button>
        </div>
      </aside>

      <div className="ups-workspace">
        <header className="ups-topbar">
          <div className="ups-topbar-left">
            <button
              ref={menuBtnRef}
              type="button"
              className="ups-menu-btn"
              onClick={() => setDrawerOpen(v => !v)}
              aria-label={drawerOpen ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'}
              aria-expanded={drawerOpen}
              aria-controls={sidebarId}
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
