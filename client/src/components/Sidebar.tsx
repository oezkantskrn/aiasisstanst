import React from 'react';
import type { AuthUser, PageId } from '../types';
import {
  IconBook,
  IconCalendar,
  IconHome,
  IconLogOut,
  IconMessage,
  IconPalette,
  IconSend,
  IconSettings,
  IconShare,
} from './Icons';

interface Props {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  user: AuthUser;
  onLogout: () => void;
  open: boolean;
  onClose: () => void;
  providerLabel: string;
}

const STUDIO_NAV: Array<{ id: PageId; label: string; icon: React.ReactNode }> = [
  { id: 'overview', label: 'Genel Bakış', icon: <IconHome /> },
  { id: 'composer', label: 'İçerik Üret & Paylaş', icon: <IconSend /> },
  { id: 'studio', label: 'Tasarım Stüdyosu', icon: <IconPalette /> },
  { id: 'chat', label: 'AI Asistan', icon: <IconMessage /> },
];

const OPS_NAV: Array<{ id: PageId; label: string; icon: React.ReactNode }> = [
  { id: 'accounts', label: 'Sosyal Hesaplar', icon: <IconShare /> },
  { id: 'knowledge', label: 'Marka Hafızası (RAG)', icon: <IconBook /> },
  { id: 'calendar', label: 'Takvim & Görevler', icon: <IconCalendar /> },
  { id: 'settings', label: 'Ayarlar & Oturumlar', icon: <IconSettings /> },
];

export function Sidebar({
  activePage,
  onNavigate,
  user,
  onLogout,
  open,
  onClose,
  providerLabel,
}: Props) {
  const initials = user.name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const pick = (id: PageId) => {
    onNavigate(id);
    onClose();
  };

  return (
    <>
      <div className={`sidebar-backdrop ${open ? 'open' : ''}`} onClick={onClose} />
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Ana menü">
        <div className="sidebar-brand">
          <div className="brand-mark">A</div>
          <div>
            <div className="brand-title">Aiasist Stüdyo</div>
            <div className="brand-sub">{providerLabel}</div>
          </div>
        </div>

        <div className="nav-group-label">Üretim</div>
        <nav className="nav-list">
          {STUDIO_NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              id={`nav-${item.id}`}
              className={`nav-item ${activePage === item.id ? 'active' : ''}`}
              onClick={() => pick(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="nav-group-label">Yönetim</div>
        <nav className="nav-list">
          {OPS_NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              id={`nav-${item.id}`}
              className={`nav-item ${activePage === item.id ? 'active' : ''}`}
              onClick={() => pick(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          {user.isDemo && (
            <span className="badge badge-accent" style={{ alignSelf: 'flex-start' }}>
              Demo Alan · Kava Roastery
            </span>
          )}
          <div className="user-pill">
            <div className="user-avatar">{initials}</div>
            <div className="user-meta">
              <div className="user-name">{user.name}</div>
              <div className="user-email">{user.email}</div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onLogout}
              title="Çıkış Yap"
              aria-label="Çıkış Yap"
              id="btn-logout"
            >
              <IconLogOut size={15} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
