import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest, formatTrDate } from '../api';
import type { AiSettings, BrandKit, SessionItem } from '../types';
import { IconCheck, IconLogOut, IconTrash } from '../components/Icons';

interface Props {
  brandKit: BrandKit;
  aiSettings: AiSettings;
  onBrandKitSaved: (bk: BrandKit) => void;
  onAiSettingsSaved: (st: AiSettings) => void;
  onLoggedOut: () => void;
  onToast: (type: 'info' | 'success' | 'error', text: string) => void;
}

export function SettingsPage({
  brandKit,
  aiSettings,
  onBrandKitSaved,
  onAiSettingsSaved,
  onLoggedOut,
  onToast,
}: Props) {
  const [bk, setBk] = useState<BrandKit>(brandKit);
  const [bkTags, setBkTags] = useState(brandKit.defaultHashtags.join(', '));
  const [savingBk, setSavingBk] = useState(false);

  const [provider, setProvider] = useState<'local' | 'gemini' | 'openai'>(aiSettings.provider);
  const [model, setModel] = useState(aiSettings.model);
  const [baseUrl, setBaseUrl] = useState(aiSettings.baseUrl);
  const [apiKey, setApiKey] = useState('');
  const [temperature, setTemperature] = useState(aiSettings.temperature);
  const [systemPrompt, setSystemPrompt] = useState(aiSettings.systemPrompt);
  const [savingAi, setSavingAi] = useState(false);
  const [testingAi, setTestingAi] = useState(false);

  const [sessions, setSessions] = useState<SessionItem[]>([]);

  const loadSessions = useCallback(async () => {
    try {
      const res = await apiRequest<{ sessions: SessionItem[] }>('/api/auth/sessions');
      setSessions(res.sessions);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    setBk(brandKit);
    setBkTags(brandKit.defaultHashtags.join(', '));
  }, [brandKit]);

  const saveBrandKit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBk(true);
    try {
      const res = await apiRequest<{ brandKit: BrandKit }>('/api/workspace/brand-kit', {
        method: 'PUT',
        body: JSON.stringify({
          ...bk,
          defaultHashtags: bkTags.split(/[,\s]+/).map((t) => t.trim().replace(/^#+/, '')).filter(Boolean),
        }),
      });
      onBrandKitSaved(res.brandKit);
      onToast('success', 'Marka kiti güncellendi.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Marka kiti kaydedilemedi.');
    } finally {
      setSavingBk(false);
    }
  };

  const saveAiSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAi(true);
    try {
      const res = await apiRequest<{ settings: AiSettings }>('/api/workspace/ai-settings', {
        method: 'PUT',
        body: JSON.stringify({
          provider,
          model,
          baseUrl,
          apiKey: apiKey.trim() || undefined,
          temperature,
          systemPrompt,
        }),
      });
      onAiSettingsSaved(res.settings);
      setApiKey('');
      onToast('success', 'AI sağlayıcı ayarları şifrelenerek kaydedildi.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Ayarlar kaydedilemedi.');
    } finally {
      setSavingAi(false);
    }
  };

  const testAi = async () => {
    setTestingAi(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/workspace/ai-settings/test', {
        method: 'POST',
      });
      onToast(res.ok ? 'success' : 'error', res.message);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Bağlantı testi başarısız.');
    } finally {
      setTestingAi(false);
    }
  };

  const revokeSession = async (id: string) => {
    try {
      const res = await apiRequest<{ revokedCurrent?: boolean }>(`/api/auth/sessions/${id}`, {
        method: 'DELETE',
      });
      if (res.revokedCurrent) {
        onLoggedOut();
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== id));
      onToast('info', 'Oturum sonlandırıldı.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Oturum kapatılamadı.');
    }
  };

  const revokeOthers = async () => {
    try {
      const res = await apiRequest<{ revokedCount: number }>('/api/auth/sessions/revoke-others', {
        method: 'POST',
      });
      await loadSessions();
      onToast('success', `${res.revokedCount} diğer oturum kapatıldı.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'İşlem başarısız.');
    }
  };

  return (
    <div className="page-container fade-in">
      <div className="page-header">
        <div>
          <h1>Ayarlar, Marka Kiti & Oturumlar</h1>
          <p className="page-subtitle">
            Gemini veya OpenAI uyumlu API anahtarınızı güvenle yapılandırın, marka kimliğinizi güncelleyin ve aktif cihaz oturumlarınızı yönetin.
          </p>
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <form className="card" style={{ display: 'flex', flexDirection: 'column', gap: 13 }} onSubmit={saveAiSettings}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <h3>AI Sağlayıcısı & Model Seçimi</h3>
            <span className="badge badge-brand">AES-256-GCM Şifreli</span>
          </div>

          <div className="field">
            <label htmlFor="ai-provider">Sağlayıcı</label>
            <select
              id="ai-provider"
              className="select"
              value={provider}
              onChange={(e) => {
                const next = e.target.value as 'local' | 'gemini' | 'openai';
                setProvider(next);
                if (next === 'gemini') setModel('gemini-2.5-flash');
                else if (next === 'openai') setModel('gpt-4o-mini');
                else setModel('aiasist-local-v1');
              }}
            >
              <option value="local">Yerel Aiasist Strateji Motoru (API Anahtarı Gerekmez)</option>
              <option value="gemini">Google Gemini REST API</option>
              <option value="openai">OpenAI Uyumlu (OpenAI / Groq / OpenRouter / Ollama)</option>
            </select>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="ai-model">Model Adı</label>
              <input id="ai-model" className="input mono" value={model} onChange={(e) => setModel(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="ai-temp">Yaratıcılık (Temperature: {temperature})</label>
              <input id="ai-temp" type="range" min={0} max={1.4} step={0.1} value={temperature} onChange={(e) => setTemperature(Number(e.target.value))} />
            </div>
          </div>

          {provider === 'openai' && (
            <div className="field">
              <label htmlFor="ai-base-url">API Base URL</label>
              <input id="ai-base-url" className="input mono" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.openai.com/v1" />
            </div>
          )}

          {provider !== 'local' && (
            <div className="field">
              <label htmlFor="ai-key">
                API Anahtarı {aiSettings.hasApiKey && <span className="text-muted mono">(Kayıtlı: {aiSettings.apiKeyPreview})</span>}
              </label>
              <input
                id="ai-key"
                type="password"
                className="input mono"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={aiSettings.hasApiKey ? 'Değiştirmek için yeni anahtar girin' : 'API anahtarınızı yapıştırın'}
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="ai-system">Ek Sistem Yönergesi (isteğe bağlı)</label>
            <textarea id="ai-system" className="textarea" rows={2} value={systemPrompt} onChange={(e) => setSystemPrompt(e.target.value)} placeholder="Örn. Tüm içeriklerde sade ve ölçülü bir dil kullan." />
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="submit" className="btn btn-primary" disabled={savingAi}>
              {savingAi ? <span className="spinner" /> : <IconCheck size={15} />}
              Ayarları Kaydet
            </button>
            <button type="button" className="btn" onClick={testAi} disabled={testingAi}>
              {testingAi ? <span className="spinner" /> : 'Bağlantıyı Test Et'}
            </button>
          </div>
        </form>

        <form className="card" style={{ display: 'flex', flexDirection: 'column', gap: 13 }} onSubmit={saveBrandKit}>
          <h3>Marka Kiti (Tasarım & AI Ortak Hafızası)</h3>
          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="bk-name">Marka Adı</label>
              <input id="bk-name" className="input" value={bk.brandName} onChange={(e) => setBk({ ...bk, brandName: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="bk-handle">Varsayılan Kullanıcı Adı</label>
              <input id="bk-handle" className="input" value={bk.handle} onChange={(e) => setBk({ ...bk, handle: e.target.value })} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="bk-tagline">Slogan</label>
            <input id="bk-tagline" className="input" value={bk.tagline} onChange={(e) => setBk({ ...bk, tagline: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="bk-tone">İletişim Dili ve Tonu</label>
            <input id="bk-tone" className="input" value={bk.voiceTone} onChange={(e) => setBk({ ...bk, voiceTone: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="bk-audience">Hedef Kitle</label>
            <input id="bk-audience" className="input" value={bk.targetAudience} onChange={(e) => setBk({ ...bk, targetAudience: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="bk-tags">Varsayılan Hashtag’ler</label>
            <input id="bk-tags" className="input" value={bkTags} onChange={(e) => setBkTags(e.target.value)} />
          </div>
          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="bk-primary">Ana Renk</label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input id="bk-primary" type="color" value={bk.primaryColor} onChange={(e) => setBk({ ...bk, primaryColor: e.target.value })} />
                <span className="mono text-xs">{bk.primaryColor}</span>
              </div>
            </div>
            <div className="field">
              <label htmlFor="bk-secondary">Vurgu Rengi</label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input id="bk-secondary" type="color" value={bk.secondaryColor} onChange={(e) => setBk({ ...bk, secondaryColor: e.target.value })} />
                <span className="mono text-xs">{bk.secondaryColor}</span>
              </div>
            </div>
          </div>
          <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} disabled={savingBk}>
            {savingBk ? <span className="spinner" /> : 'Marka Kitini Kaydet'}
          </button>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3>Aktif Oturumlar ({sessions.length})</h3>
            <p className="text-xs text-muted">Oturum anahtarları sunucuda SHA-256 özeti olarak HTTP-only çerezle korunur.</p>
          </div>
          {sessions.length > 1 && (
            <button type="button" className="btn btn-sm btn-danger" onClick={revokeOthers}>
              <IconLogOut size={13} /> Diğer Tüm Oturumları Kapat
            </button>
          )}
        </div>

        <div className="list-stack">
          {sessions.map((s) => (
            <div key={s.id} className="list-row">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 13.5 }}>{s.label}</strong>
                  {s.current && <span className="badge badge-success">Bu Cihaz</span>}
                </div>
                <div className="text-xs text-muted">
                  IP: {s.ipAddress} · Son etkinlik: {formatTrDate(s.lastSeenAt)} · Bitiş: {formatTrDate(s.expiresAt, false)}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => revokeSession(s.id)}
                title="Oturumu sonlandır"
              >
                <IconTrash size={14} /> Kapat
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
