import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest, formatCompactNumber, formatTrDate, PLATFORM_COLORS, PLATFORM_NAMES } from '../api';
import type { PlatformId, SocialAccount } from '../types';
import { IconPlus, IconRefresh, IconTrash } from '../components/Icons';

interface Props {
  onToast: (type: 'info' | 'success' | 'error', text: string) => void;
}

const ALL_PLATFORMS: PlatformId[] = [
  'instagram',
  'tiktok',
  'youtube',
  'x',
  'linkedin',
  'facebook',
  'threads',
  'pinterest',
];

export function AccountsPage({ onToast }: Props) {
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  const [platform, setPlatform] = useState<PlatformId>('instagram');
  const [accountName, setAccountName] = useState('');
  const [handle, setHandle] = useState('');
  const [followersCount, setFollowersCount] = useState('0');
  const [connectionMode, setConnectionMode] = useState<'sandbox' | 'webhook'>('sandbox');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [defaultTone, setDefaultTone] = useState('');
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ accounts: SocialAccount[] }>('/api/accounts');
      setAccounts(res.accounts);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Hesaplar yüklenemedi.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ account: SocialAccount }>('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({
          platform,
          accountName,
          handle,
          followersCount: Number(followersCount || 0),
          connectionMode,
          webhookUrl,
          apiToken,
          defaultTone,
        }),
      });
      setAccounts((prev) => [res.account, ...prev]);
      setShowModal(false);
      setAccountName('');
      setHandle('');
      setFollowersCount('0');
      setWebhookUrl('');
      setApiToken('');
      setDefaultTone('');
      onToast('success', `${PLATFORM_NAMES[platform]} hesabı eklendi.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Hesap eklenemedi.');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (acc: SocialAccount) => {
    const next = acc.status === 'active' ? 'paused' : 'active';
    try {
      const res = await apiRequest<{ account: SocialAccount }>(`/api/accounts/${acc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      setAccounts((prev) => prev.map((a) => (a.id === acc.id ? res.account : a)));
      onToast('info', `${acc.accountName} ${next === 'active' ? 'etkinleştirildi' : 'duraklatıldı'}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Durum güncellenemedi.');
    }
  };

  const testConnection = async (acc: SocialAccount) => {
    setTestingId(acc.id);
    try {
      const res = await apiRequest<{ ok: boolean; message: string; checkedAt?: string }>(
        `/api/accounts/${acc.id}/test`,
        { method: 'POST' },
      );
      onToast(res.ok ? 'success' : 'error', res.message);
      if (res.checkedAt) {
        setAccounts((prev) =>
          prev.map((a) => (a.id === acc.id ? { ...a, lastCheckedAt: res.checkedAt! } : a)),
        );
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Bağlantı testi başarısız.');
    } finally {
      setTestingId(null);
    }
  };

  const deleteAccount = async (acc: SocialAccount) => {
    try {
      await apiRequest(`/api/accounts/${acc.id}`, { method: 'DELETE' });
      setAccounts((prev) => prev.filter((a) => a.id !== acc.id));
      onToast('info', `${acc.accountName} kaldırıldı.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Hesap silinemedi.');
    }
  };

  if (loading) {
    return <div className="empty-state"><span className="spinner" /><span>Sosyal hesaplar yükleniyor…</span></div>;
  }

  return (
    <div className="page-container fade-in">
      <div className="page-header">
        <div>
          <h1>Sosyal Medya Hesapları</h1>
          <p className="page-subtitle">
            Tüm marka veya içerik üreticisi hesaplarınızı tek merkezden yönetin. Sandbox modunda güvenle simülasyon yapabilir veya Make/n8n/Zapier webhook URL’si bağlayabilirsiniz.
          </p>
        </div>
        <button type="button" id="btn-add-account" className="btn btn-primary" onClick={() => setShowModal(true)}>
          <IconPlus size={15} /> Yeni Hesap Bağla
        </button>
      </div>

      <div className="notice notice-info">
        <span>
          <strong>Şeffaf Bağlantı Mimarisi:</strong> Resmî OAuth uygulamaları (Meta Graph, X API v2, TikTok Content Posting, LinkedIn API) geliştirici onayı gerektirir. Geliştirme ve test ortamında hesaplar varsayılan olarak <strong>Sandbox Modu</strong> ile çalışır; gerçek dışa aktarım için <strong>Webhook Modu</strong> ile kendi otomasyon köprünüze JSON payload gönderebilirsiniz.
        </span>
      </div>

      {accounts.length === 0 ? (
        <div className="card empty-state">
          <h3>Henüz bağlı sosyal medya hesabı yok</h3>
          <p className="text-sm text-muted">İlk hesabınızı ekleyerek çoklu paylaşım editörünü aktif edin.</p>
          <button type="button" className="btn btn-primary" onClick={() => setShowModal(true)}>
            <IconPlus size={15} /> Hesap Ekle
          </button>
        </div>
      ) : (
        <div className="grid-auto">
          {accounts.map((acc) => (
            <div key={acc.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <div
                    className="preview-avatar"
                    style={{ background: PLATFORM_COLORS[acc.platform] || '#0F5C52', borderRadius: 12 }}
                  >
                    {PLATFORM_NAMES[acc.platform]?.slice(0, 2).toUpperCase()}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {acc.accountName}
                    </div>
                    <div className="text-xs text-muted">{PLATFORM_NAMES[acc.platform]} · {acc.handle}</div>
                  </div>
                </div>
                <span className={`badge ${acc.status === 'active' ? 'badge-success' : acc.status === 'paused' ? 'badge-warning' : 'badge-danger'}`}>
                  {acc.status === 'active' ? 'Aktif' : acc.status === 'paused' ? 'Duraklatıldı' : 'Süresi Doldu'}
                </span>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span className="badge badge-neutral">
                  {formatCompactNumber(acc.followersCount)} takipçi
                </span>
                <span className={`badge ${acc.connectionMode === 'webhook' ? 'badge-brand' : 'badge-neutral'}`}>
                  {acc.connectionMode === 'webhook' ? 'Webhook' : 'Sandbox Modu'}
                </span>
                {acc.hasToken && (
                  <span className="badge badge-neutral mono" style={{ fontSize: 10.5 }}>
                    Token: {acc.tokenPreview}
                  </span>
                )}
              </div>

              {acc.defaultTone && (
                <p className="text-xs text-secondary">{acc.defaultTone}</p>
              )}

              <div className="text-xs text-muted">
                Son kontrol: {formatTrDate(acc.lastCheckedAt)}
              </div>

              <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={testingId === acc.id}
                  onClick={() => testConnection(acc)}
                >
                  <IconRefresh size={13} /> Test
                </button>
                <button type="button" className="btn btn-sm" onClick={() => toggleStatus(acc)}>
                  {acc.status === 'active' ? 'Duraklat' : 'Etkinleştir'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  style={{ marginLeft: 'auto' }}
                  onClick={() => deleteAccount(acc)}
                  title="Hesabı Kaldır"
                >
                  <IconTrash size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleCreate}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <h2>Yeni Sosyal Medya Hesabı</h2>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setShowModal(false)}>Kapat</button>
            </div>

            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="acc-platform">Platform</label>
                <select id="acc-platform" className="select" value={platform} onChange={(e) => setPlatform(e.target.value as PlatformId)}>
                  {ALL_PLATFORMS.map((p) => (
                    <option key={p} value={p}>{PLATFORM_NAMES[p]}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="acc-mode">Bağlantı Modu</label>
                <select id="acc-mode" className="select" value={connectionMode} onChange={(e) => setConnectionMode(e.target.value as 'sandbox' | 'webhook')}>
                  <option value="sandbox">Sandbox (Simülasyon)</option>
                  <option value="webhook">Webhook Köprüsü (n8n/Make/API)</option>
                </select>
              </div>
            </div>

            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="acc-name">Hesap Görünen Adı</label>
                <input id="acc-name" className="input" value={accountName} onChange={(e) => setAccountName(e.target.value)} placeholder="Örn. Kava Studio" required />
              </div>
              <div className="field">
                <label htmlFor="acc-handle">Kullanıcı Adı (@handle)</label>
                <input id="acc-handle" className="input" value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@kavastudio" required />
              </div>
            </div>

            <div className="field">
              <label htmlFor="acc-followers">Takipçi Sayısı (isteğe bağlı)</label>
              <input id="acc-followers" type="number" min={0} className="input" value={followersCount} onChange={(e) => setFollowersCount(e.target.value)} />
            </div>

            {connectionMode === 'webhook' && (
              <>
                <div className="field">
                  <label htmlFor="acc-webhook">Webhook URL (HTTP POST)</label>
                  <input id="acc-webhook" type="url" className="input" value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} placeholder="https://hook.eu2.make.com/..." required />
                </div>
                <div className="field">
                  <label htmlFor="acc-token">Bearer Token (AES-256-GCM ile şifrelenir, isteğe bağlı)</label>
                  <input id="acc-token" type="password" className="input" value={apiToken} onChange={(e) => setApiToken(e.target.value)} placeholder="Opsiyonel yetkilendirme anahtarı" />
                </div>
              </>
            )}

            <div className="field">
              <label htmlFor="acc-tone">Bu Kanal İçin Varsayılan Üslup</label>
              <input id="acc-tone" className="input" value={defaultTone} onChange={(e) => setDefaultTone(e.target.value)} placeholder="Örn. Kısa, enerjik ve samimi" />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setShowModal(false)}>İptal</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? <span className="spinner" /> : 'Hesabı Kaydet'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
