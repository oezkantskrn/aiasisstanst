import React, { useState } from 'react';
import { apiRequest } from '../api';
import type { AuthUser } from '../types';
import { IconSparkles } from './Icons';

interface Props {
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthScreen({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const path = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const body = mode === 'login' ? { email, password } : { name, email, password };
      const res = await apiRequest<{ user: AuthUser }>(path, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İşlem başarısız oldu.');
    } finally {
      setLoading(false);
    }
  };

  const openDemo = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/demo', { method: 'POST' });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo hesabı açılamadı.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-screen">
      <div className="auth-visual">
        <img src="/assets/hero-studio.jpg" alt="Aiasist Stüdyo yaratıcı masa" />
        <div className="auth-visual-scrim" />

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="brand-mark" style={{ background: '#FAF9F6', color: '#0F5C52' }}>A</div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>Aiasist Stüdyo</div>
            <div style={{ fontSize: 11.5, opacity: 0.78 }}>Çok Kanallı Sosyal Medya Merkezi</div>
          </div>
        </div>

        <div>
          <h1 className="auth-headline">Tüm kanallar için tek bir yaratıcı stüdyo.</h1>
          <div className="auth-points">
            <div className="auth-point">
              <span className="auth-dot" />
              <span>Instagram, TikTok, YouTube, X, LinkedIn, Threads, Facebook ve Pinterest hesaplarını tek panelden yönetin.</span>
            </div>
            <div className="auth-point">
              <span className="auth-dot" />
              <span>Marka belgelerinizi (RAG) tanıyan yapay zeka asistanıyla her platforma özel metin üretin.</span>
            </div>
            <div className="auth-point">
              <span className="auth-dot" />
              <span>Dahili açık tasarım stüdyosunda 1:1, 4:5, 9:16 ve 16:9 görseller hazırlayıp anında paylaşıma bağlayın.</span>
            </div>
          </div>
        </div>

        <div style={{ fontSize: 12, color: 'rgba(250, 249, 246, 0.92)', textShadow: '0 1px 2px rgba(0,0,0,0.3)' }}>
          Yerel API anahtarsız motor + Gemini ve OpenAI uyumlu model desteği
        </div>
      </div>

      <div className="auth-panel">
        <div className="auth-card fade-in">
          <div>
            <div className="tabs" role="tablist" style={{ marginBottom: 18 }}>
              <button
                type="button"
                className={`tab-btn ${mode === 'login' ? 'active' : ''}`}
                onClick={() => { setMode('login'); setError(''); }}
              >
                Giriş Yap
              </button>
              <button
                type="button"
                className={`tab-btn ${mode === 'signup' ? 'active' : ''}`}
                onClick={() => { setMode('signup'); setError(''); }}
              >
                Hesap Oluştur
              </button>
            </div>
            <h2>{mode === 'login' ? 'Stüdyonuza hoş geldiniz' : 'Yeni çalışma alanı başlatın'}</h2>
            <p className="text-muted text-sm" style={{ marginTop: 4 }}>
              {mode === 'login'
                ? 'Sosyal medya hesaplarınıza ve içerik takviminize devam edin.'
                : 'İşletmeniz veya içerik markanız için izole bir alan oluşturun.'}
            </p>
          </div>

          {error && <div className="notice notice-danger">{error}</div>}

          <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            {mode === 'signup' && (
              <div className="field">
                <label htmlFor="auth-name">Ad Soyad / Marka Adı</label>
                <input
                  id="auth-name"
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Örn. Selin Aksoy"
                  required
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="auth-email">E-posta</label>
              <input
                id="auth-email"
                className="input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ad@markaniz.com"
                required
              />
            </div>

            <div className="field">
              <label htmlFor="auth-password">Parola</label>
              <input
                id="auth-password"
                className="input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="En az 6 karakter"
                required
                minLength={6}
              />
            </div>

            <button type="submit" className="btn btn-primary btn-lg" disabled={loading}>
              {loading ? <span className="spinner" /> : mode === 'login' ? 'Giriş Yap' : 'Hesabı Oluştur'}
            </button>
          </form>

          <div className="divider-text">veya hemen keşfet</div>

          <button type="button" className="btn btn-lg" onClick={openDemo} disabled={loading} id="btn-demo-workspace">
            <IconSparkles size={16} />
            Demo Stüdyoyu Aç (Kava Roastery)
          </button>
        </div>
      </div>
    </div>
  );
}
