import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from './api';
import type {
  AiSettings,
  AuthUser,
  BrandKit,
  ComposerSeed,
  MediaAsset,
  PageId,
  ToastMessage,
} from './types';
import { AuthScreen } from './components/AuthScreen';
import { Sidebar } from './components/Sidebar';
import { IconMenu } from './components/Icons';
import { OverviewPage } from './pages/OverviewPage';
import { ComposerPage } from './pages/ComposerPage';
import { DesignStudioPage } from './pages/DesignStudioPage';
import { ChatPage } from './pages/ChatPage';
import { AccountsPage } from './pages/AccountsPage';
import { KnowledgePage } from './pages/KnowledgePage';
import { CalendarTasksPage } from './pages/CalendarTasksPage';
import { SettingsPage } from './pages/SettingsPage';

const DEFAULT_BRAND: BrandKit = {
  brandName: 'Markam',
  tagline: '',
  handle: '@markam',
  voiceTone: 'Samimi, net ve değer odaklı',
  targetAudience: '',
  primaryColor: '#0F5C52',
  secondaryColor: '#C95432',
  accentColor: '#F7F5F0',
  defaultHashtags: [],
};

const DEFAULT_AI: AiSettings = {
  provider: 'local',
  model: 'aiasist-local-v1',
  baseUrl: 'https://api.openai.com/v1',
  hasApiKey: false,
  apiKeyPreview: '',
  temperature: 0.7,
  systemPrompt: '',
};

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [booting, setBooting] = useState(true);
  const [page, setPage] = useState<PageId>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [brandKit, setBrandKit] = useState<BrandKit>(DEFAULT_BRAND);
  const [aiSettings, setAiSettings] = useState<AiSettings>(DEFAULT_AI);
  const [composerSeed, setComposerSeed] = useState<ComposerSeed | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((type: 'info' | 'success' | 'error', text: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const loadWorkspacePrefs = useCallback(async () => {
    try {
      const [bkRes, aiRes] = await Promise.all([
        apiRequest<{ brandKit: BrandKit }>('/api/workspace/brand-kit'),
        apiRequest<{ settings: AiSettings }>('/api/workspace/ai-settings'),
      ]);
      setBrandKit(bkRes.brandKit);
      setAiSettings(aiRes.settings);
    } catch {
      // keep defaults if unauthorized during transition
    }
  }, []);

  useEffect(() => {
    apiRequest<{ user: AuthUser | null }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        if (res.user) loadWorkspacePrefs();
      })
      .catch(() => setUser(null))
      .finally(() => setBooting(false));
  }, [loadWorkspacePrefs]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [page]);

  const handleAuthenticated = (nextUser: AuthUser) => {
    setUser(nextUser);
    setPage('overview');
    loadWorkspacePrefs();
    pushToast('success', `Hoş geldin, ${nextUser.name}!`);
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setUser(null);
    setBrandKit(DEFAULT_BRAND);
    setAiSettings(DEFAULT_AI);
    setComposerSeed(null);
  };

  const handleAttachMediaToComposer = (asset: MediaAsset) => {
    setComposerSeed({ media: asset });
    setPage('composer');
  };

  const handleSendTextToComposer = (text: string) => {
    setComposerSeed({ body: text });
    setPage('composer');
  };

  const handleSendNoteToComposer = (title: string, content: string) => {
    setComposerSeed({ title, body: content });
    setPage('composer');
  };

  const providerLabel =
    aiSettings.provider === 'gemini'
      ? `Gemini · ${aiSettings.model}`
      : aiSettings.provider === 'openai'
        ? `OpenAI · ${aiSettings.model}`
        : 'Yerel AI Motoru';

  if (booting) {
    return (
      <div className="empty-state" style={{ minHeight: '100vh', justifyContent: 'center' }}>
        <span className="spinner" />
        <span className="text-sm">Aiasist Stüdyo hazırlanıyor…</span>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthScreen onAuthenticated={handleAuthenticated} />
        <div className="toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast toast-${t.type}`}>{t.text}</div>
          ))}
        </div>
      </>
    );
  }

  return (
    <div className="app-shell">
      <Sidebar
        activePage={page}
        onNavigate={setPage}
        user={user}
        onLogout={handleLogout}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        providerLabel={providerLabel}
      />

      <main className="main-area">
        <header className="mobile-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <div className="brand-mark" style={{ width: 28, height: 28, fontSize: 16 }}>A</div>
            <strong>Aiasist Stüdyo</strong>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setSidebarOpen(true)}
            aria-label="Menüyü aç"
          >
            <IconMenu size={16} />
          </button>
        </header>

        {page === 'overview' && (
          <OverviewPage brandKit={brandKit} onNavigate={setPage} onToast={pushToast} />
        )}
        {page === 'composer' && (
          <ComposerPage
            brandKit={brandKit}
            seed={composerSeed}
            onClearSeed={() => setComposerSeed(null)}
            onNavigate={setPage}
            onToast={pushToast}
          />
        )}
        {page === 'studio' && (
          <DesignStudioPage
            brandKit={brandKit}
            onAttachToComposer={handleAttachMediaToComposer}
            onToast={pushToast}
          />
        )}
        {page === 'chat' && (
          <ChatPage
            onSendToComposer={handleSendTextToComposer}
            providerLabel={providerLabel}
            onToast={pushToast}
          />
        )}
        {page === 'accounts' && <AccountsPage onToast={pushToast} />}
        {page === 'knowledge' && (
          <KnowledgePage onUseMedia={handleAttachMediaToComposer} onToast={pushToast} />
        )}
        {page === 'calendar' && (
          <CalendarTasksPage
            onSendNoteToComposer={handleSendNoteToComposer}
            onToast={pushToast}
          />
        )}
        {page === 'settings' && (
          <SettingsPage
            brandKit={brandKit}
            aiSettings={aiSettings}
            onBrandKitSaved={setBrandKit}
            onAiSettingsSaved={setAiSettings}
            onLoggedOut={handleLogout}
            onToast={pushToast}
          />
        )}
      </main>

      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`}>{t.text}</div>
        ))}
      </div>
    </div>
  );
}
