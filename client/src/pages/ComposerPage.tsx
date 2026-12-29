import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, formatTrDate, PLATFORM_COLORS, PLATFORM_NAMES } from '../api';
import type {
  BrandKit,
  ComposerSeed,
  MediaAsset,
  PageId,
  PlatformId,
  PlatformValidation,
  PostItem,
  RagCitation,
  SocialAccount,
} from '../types';
import { PostPreview } from '../components/PostPreview';
import { IconCheck, IconPalette, IconRefresh, IconSend, IconSparkles, IconTrash } from '../components/Icons';

interface Props {
  brandKit: BrandKit;
  seed: ComposerSeed | null;
  onClearSeed: () => void;
  onNavigate: (page: PageId) => void;
  onToast: (type: 'info' | 'success' | 'error', text: string) => void;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  published: { label: 'Yayınlandı', cls: 'badge-success' },
  scheduled: { label: 'Planlandı', cls: 'badge-brand' },
  draft: { label: 'Taslak', cls: 'badge-neutral' },
  partial: { label: 'Kısmi Başarı', cls: 'badge-warning' },
  failed: { label: 'Başarısız', cls: 'badge-danger' },
};

export function ComposerPage({ brandKit, seed, onClearSeed, onNavigate, onToast }: Props) {
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [title, setTitle] = useState('');
  const [masterBody, setMasterBody] = useState('');
  const [hashtagInput, setHashtagInput] = useState('');
  const [campaignTag, setCampaignTag] = useState('');
  const [aiTopic, setAiTopic] = useState('');
  const [selectedMedia, setSelectedMedia] = useState<MediaAsset | null>(null);
  const [variants, setVariants] = useState<Record<string, { title?: string; body: string }>>({});
  const [citations, setCitations] = useState<RagCitation[]>([]);
  const [validations, setValidations] = useState<PlatformValidation[]>([]);
  const [previewPlatform, setPreviewPlatform] = useState<PlatformId>('instagram');
  const [scheduleAt, setScheduleAt] = useState('');

  const [loading, setLoading] = useState(true);
  const [adapting, setAdapting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [accRes, medRes, postRes] = await Promise.all([
        apiRequest<{ accounts: SocialAccount[] }>('/api/accounts'),
        apiRequest<{ assets: MediaAsset[] }>('/api/media'),
        apiRequest<{ posts: PostItem[] }>('/api/posts'),
      ]);
      setAccounts(accRes.accounts);
      setMediaAssets(medRes.assets);
      setPosts(postRes.posts);
      setSelectedIds((prev) =>
        prev.length > 0
          ? prev.filter((id) => accRes.accounts.some((a) => a.id === id))
          : accRes.accounts.filter((a) => a.status === 'active').map((a) => a.id),
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Veriler yüklenemedi.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!seed) return;
    if (seed.title !== undefined) setTitle(seed.title);
    if (seed.body !== undefined) setMasterBody(seed.body);
    if (seed.hashtags?.length) setHashtagInput(seed.hashtags.join(', '));
    if (seed.media) {
      setSelectedMedia(seed.media);
      setMediaAssets((prev) => (prev.some((m) => m.id === seed.media!.id) ? prev : [seed.media!, ...prev]));
    }
    onToast('success', 'İçerik taslağa aktarıldı.');
    onClearSeed();
  }, [seed, onClearSeed, onToast]);

  const hashtags = useMemo(
    () =>
      hashtagInput
        .split(/[,\s]+/)
        .map((h) => h.trim().replace(/^#+/, ''))
        .filter(Boolean),
    [hashtagInput],
  );

  const selectedAccounts = useMemo(
    () => accounts.filter((a) => selectedIds.includes(a.id)),
    [accounts, selectedIds],
  );

  const selectedPlatforms = useMemo(
    () => [...new Set(selectedAccounts.map((a) => a.platform))] as PlatformId[],
    [selectedAccounts],
  );

  useEffect(() => {
    if (selectedPlatforms.length > 0 && !selectedPlatforms.includes(previewPlatform)) {
      setPreviewPlatform(selectedPlatforms[0]);
    }
  }, [selectedPlatforms, previewPlatform]);

  // Live debounced cross-platform validation
  useEffect(() => {
    if (selectedPlatforms.length === 0) {
      setValidations([]);
      return;
    }
    const timer = setTimeout(() => {
      apiRequest<{ results: PlatformValidation[] }>('/api/posts/validate', {
        method: 'POST',
        body: JSON.stringify({
          title,
          masterBody,
          hashtags,
          hasMedia: Boolean(selectedMedia),
          mediaRatio: selectedMedia?.aspectRatio || null,
          variants,
          platforms: selectedPlatforms,
        }),
      })
        .then((res) => setValidations(res.results))
        .catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [title, masterBody, hashtags, selectedMedia, variants, selectedPlatforms]);

  const toggleAccount = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleAiAdapt = async () => {
    if (!masterBody.trim() && !aiTopic.trim()) {
      onToast('error', 'Lütfen önce bir ana metin veya AI konu fikri yazın.');
      return;
    }
    setAdapting(true);
    try {
      const targetPlatforms = selectedPlatforms.length > 0 ? selectedPlatforms : (['instagram', 'x', 'linkedin'] as PlatformId[]);
      const res = await apiRequest<{
        masterBody: string;
        hashtags: string[];
        variants: Record<string, { title?: string; body: string }>;
        citations: RagCitation[];
        provider: string;
      }>('/api/posts/adapt', {
        method: 'POST',
        body: JSON.stringify({
          topic: aiTopic.trim(),
          title,
          masterBody,
          hashtags,
          platforms: targetPlatforms,
        }),
      });
      if (!masterBody.trim() && res.masterBody) setMasterBody(res.masterBody);
      if (hashtags.length === 0 && res.hashtags?.length) setHashtagInput(res.hashtags.join(', '));
      setVariants((prev) => ({ ...prev, ...res.variants }));
      setCitations(res.citations || []);
      onToast(
        'success',
        `${targetPlatforms.length} platform için içerik uyarlandı (${res.provider === 'local' ? 'Yerel AI' : res.provider}).`,
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'AI uyarlama başarısız oldu.');
    } finally {
      setAdapting(false);
    }
  };

  const handleSubmit = async (action: 'draft' | 'schedule' | 'publish') => {
    if (!masterBody.trim()) {
      onToast('error', 'Gönderi ana metni boş bırakılamaz.');
      return;
    }
    if ((action === 'publish' || action === 'schedule') && selectedIds.length === 0) {
      onToast('error', 'En az bir sosyal medya hesabı seçin.');
      return;
    }
    if (action === 'schedule' && !scheduleAt) {
      onToast('error', 'Lütfen planlama tarih ve saatini seçin.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ post: PostItem }>('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          title,
          masterBody,
          hashtags,
          accountIds: selectedIds,
          mediaId: selectedMedia?.id || null,
          mediaUrl: selectedMedia?.url || null,
          mediaRatio: selectedMedia?.aspectRatio || null,
          variants,
          campaignTag,
          action,
          scheduledAt: action === 'schedule' ? new Date(scheduleAt).toISOString() : null,
        }),
      });
      setPosts((prev) => [res.post, ...prev]);
      if (action === 'publish') {
        const s = res.post.status;
        onToast(
          s === 'published' ? 'success' : 'error',
          s === 'published'
            ? 'Gönderi seçili tüm hesaplarda yayınlandı.'
            : s === 'partial'
              ? 'Bazı hesaplarda hata oluştu. Aşağıdan hatalı kanalı yeniden deneyebilirsiniz.'
              : 'Yayınlama başarısız oldu. Hata mesajlarını kontrol edin.',
        );
      } else if (action === 'schedule') {
        onToast('success', 'Gönderi takvime eklendi.');
      } else {
        onToast('success', 'Taslak kaydedildi.');
      }
      setTitle('');
      setMasterBody('');
      setHashtagInput('');
      setCampaignTag('');
      setSelectedMedia(null);
      setVariants({});
      setCitations([]);
      setAiTopic('');
      setScheduleAt('');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gönderi kaydedilemedi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryTarget = async (postId: string, targetId: string) => {
    setRetryingId(targetId);
    try {
      const res = await apiRequest<{ post: PostItem }>(`/api/posts/${postId}/targets/${targetId}/retry`, {
        method: 'POST',
      });
      setPosts((prev) => prev.map((p) => (p.id === postId ? res.post : p)));
      onToast('success', 'Hedef hesap yeniden denendi.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Yeniden deneme başarısız oldu.');
    } finally {
      setRetryingId(null);
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await apiRequest(`/api/posts/${postId}`, { method: 'DELETE' });
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      onToast('info', 'Gönderi silindi.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Silme işlemi başarısız.');
    }
  };

  const previewAccount = selectedAccounts.find((a) => a.platform === previewPlatform);
  const previewVariant = variants[previewPlatform];
  const hasBlockingError = validations.some((v) => !v.valid);

  if (loading) {
    return <div className="empty-state"><span className="spinner" /><span>İçerik stüdyosu yükleniyor…</span></div>;
  }

  return (
    <div className="page-container fade-in">
      <div className="page-header">
        <div>
          <h1>İçerik Üret & Çoklu Paylaş</h1>
          <p className="page-subtitle">
            Tek bir ana fikir yazın, yapay zeka her sosyal kanalın karakter sınırına ve tonuna göre uyarlasın; aynı anda yayınlayın veya planlayın.
          </p>
        </div>
        <button type="button" className="btn" onClick={() => onNavigate('studio')}>
          <IconPalette size={15} /> Tasarım Stüdyosu’nda Görsel Hazırla
        </button>
      </div>

      <div className="composer-grid">
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span className="field-label">1. Hedef Sosyal Medya Hesapları ({selectedIds.length} seçili)</span>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() =>
                  setSelectedIds(
                    selectedIds.length === accounts.length ? [] : accounts.filter((a) => a.status === 'active').map((a) => a.id),
                  )
                }
              >
                {selectedIds.length === accounts.length ? 'Tümünü Kaldır' : 'Aktiflerin Tümünü Seç'}
              </button>
            </div>

            {accounts.length === 0 ? (
              <div className="notice notice-warning">
                <span>Henüz sosyal medya hesabı eklemediniz.</span>
                <button type="button" className="btn btn-sm" onClick={() => onNavigate('accounts')}>
                  Hesap Ekle
                </button>
              </div>
            ) : (
              <div className="account-selector-grid">
                {accounts.map((acc) => {
                  const selected = selectedIds.includes(acc.id);
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      className={`account-toggle ${selected ? 'selected' : ''}`}
                      onClick={() => toggleAccount(acc.id)}
                    >
                      <span
                        className="platform-dot"
                        style={{ background: PLATFORM_COLORS[acc.platform] || '#0F5C52' }}
                      />
                      <span>{PLATFORM_NAMES[acc.platform]}</span>
                      <span className="text-xs text-muted">{acc.handle}</span>
                      {acc.status !== 'active' && (
                        <span className="badge badge-warning" style={{ fontSize: 10 }}>
                          {acc.status === 'paused' ? 'Duraklatıldı' : 'Süresi Doldu'}
                        </span>
                      )}
                      {selected && <IconCheck size={14} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card-muted" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="field-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <IconSparkles size={14} /> AI İçerik Üretici & Platform Uyarlayıcı
            </span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                className="input"
                style={{ flex: 1, minWidth: 200 }}
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                placeholder="Örn. Yeni sezon soğuk demleme kahve lansmanı için samimi duyuru"
              />
              <button
                type="button"
                id="btn-ai-adapt"
                className="btn btn-accent"
                onClick={handleAiAdapt}
                disabled={adapting}
              >
                {adapting ? <span className="spinner" /> : <IconSparkles size={15} />}
                {masterBody.trim() ? 'Platforma Göre Uyarla' : 'AI ile Üret & Uyarla'}
              </button>
            </div>
            {citations.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="text-xs text-muted">Kullanılan Marka Kaynakları:</span>
                {citations.map((c) => (
                  <span key={c.chunkId} className="badge badge-brand">{c.docTitle}</span>
                ))}
              </div>
            )}
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="post-title">Başlık (YouTube / Pinterest / LinkedIn)</label>
              <input
                id="post-title"
                className="input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Örn. Yeni Hasat: Etiyopya Yirgacheffe"
              />
            </div>
            <div className="field">
              <label htmlFor="post-campaign">Kampanya Etiketi (İsteğe Bağlı)</label>
              <input
                id="post-campaign"
                className="input"
                value={campaignTag}
                onChange={(e) => setCampaignTag(e.target.value)}
                placeholder="Örn. Kış Lansmanı"
              />
            </div>
          </div>

          <div className="field">
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <label htmlFor="post-master-body">2. Ana İçerik Metni</label>
              <span className="text-xs mono text-muted">{masterBody.length} karakter</span>
            </div>
            <textarea
              id="post-master-body"
              className="textarea"
              rows={5}
              value={masterBody}
              onChange={(e) => setMasterBody(e.target.value)}
              placeholder="Tüm hesaplara uyarlanacak ana mesajınızı yazın veya yukarıdan AI ile üretin…"
            />
          </div>

          <div className="field">
            <label htmlFor="post-hashtags">Hashtag’ler (virgül veya boşlukla)</label>
            <input
              id="post-hashtags"
              className="input"
              value={hashtagInput}
              onChange={(e) => setHashtagInput(e.target.value)}
              placeholder={brandKit.defaultHashtags.join(', ') || 'SosyalMedya, İçerikÜretimi'}
            />
          </div>

          <div className="field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="field-label">3. Görsel Seçimi ({selectedMedia ? selectedMedia.title : 'Seçilmedi'})</span>
              {selectedMedia && (
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSelectedMedia(null)}>
                  Görseli Kaldır
                </button>
              )}
            </div>
            <div className="media-strip">
              {mediaAssets.map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  className={`media-thumb ${selectedMedia?.id === asset.id ? 'selected' : ''}`}
                  onClick={() => setSelectedMedia(asset)}
                  title={`${asset.title} (${asset.aspectRatio || 'oto'})`}
                >
                  <img src={asset.url} alt={asset.title} />
                </button>
              ))}
              <button
                type="button"
                className="media-thumb"
                onClick={() => onNavigate('studio')}
                title="Tasarım Stüdyosu'nda yeni görsel oluştur"
                style={{ display: 'grid', placeItems: 'center', border: '1px dashed var(--border-strong)', color: 'var(--ink-muted)' }}
              >
                <IconPalette size={20} />
              </button>
            </div>
          </div>

          {Object.keys(variants).length > 0 && selectedPlatforms.length > 0 && (
            <div className="field">
              <span className="field-label">Platforma Özel Düzenlenen Metin ({PLATFORM_NAMES[previewPlatform]})</span>
              <textarea
                className="textarea"
                rows={4}
                value={variants[previewPlatform]?.body ?? masterBody}
                onChange={(e) =>
                  setVariants((prev) => ({
                    ...prev,
                    [previewPlatform]: {
                      ...prev[previewPlatform],
                      body: e.target.value,
                    },
                  }))
                }
              />
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
            <div className="form-grid-2" style={{ alignItems: 'end' }}>
              <div className="field">
                <label htmlFor="post-schedule">Zamanlanmış Yayın (İsteğe Bağlı)</label>
                <input
                  id="post-schedule"
                  type="datetime-local"
                  className="input"
                  value={scheduleAt}
                  onChange={(e) => setScheduleAt(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn"
                  disabled={submitting}
                  onClick={() => handleSubmit('draft')}
                >
                  Taslak Kaydet
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={submitting || !scheduleAt}
                  onClick={() => handleSubmit('schedule')}
                >
                  Planla
                </button>
                <button
                  type="button"
                  id="btn-publish-now"
                  className="btn btn-primary"
                  disabled={submitting || selectedIds.length === 0}
                  onClick={() => handleSubmit('publish')}
                >
                  {submitting ? <span className="spinner" /> : <IconSend size={15} />}
                  Hemen Paylaş ({selectedIds.length})
                </button>
              </div>
            </div>
            {hasBlockingError && (
              <div className="notice notice-warning">
                <span>
                  Bazı platformlarda sınır aşımı veya doğrulama hatası var. Yayınlamadan önce <strong>Platforma Göre Uyarla</strong> düğmesiyle otomatik kısaltabilirsiniz; hata veren kanallar izole edilir ve diğer hesaplar yayınlanır.
                </span>
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-header" style={{ flexWrap: 'wrap', gap: 8 }}>
              <h3>Canlı Platform Önizlemesi</h3>
              <div className="tabs" style={{ flexWrap: 'nowrap', overflowX: 'auto', maxWidth: '100%' }}>
                {selectedPlatforms.slice(0, 6).map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`tab-btn ${previewPlatform === p ? 'active' : ''}`}
                    style={{ padding: '5px 9px', fontSize: 11.5, whiteSpace: 'nowrap' }}
                    onClick={() => setPreviewPlatform(p)}
                  >
                    {PLATFORM_NAMES[p]?.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>

            <PostPreview
              platform={previewPlatform}
              accountName={previewAccount?.accountName || brandKit.brandName}
              handle={previewAccount?.handle || brandKit.handle}
              title={previewVariant?.title ?? title}
              body={previewVariant?.body ?? masterBody}
              hashtags={hashtags}
              usingVariant={Boolean(previewVariant?.body?.trim())}
              mediaUrl={selectedMedia?.url}
            />
          </div>

          <div className="card">
            <div className="card-header">
              <h3>Platform Hazırlık Kontrolü</h3>
              <span className="text-xs text-muted">Otomatik Analiz</span>
            </div>
            {validations.length === 0 ? (
              <p className="text-sm text-muted">Kontrol için en az bir sosyal medya hesabı seçin.</p>
            ) : (
              <div className="list-stack">
                {validations.map((v) => (
                  <div key={v.platform} className="readiness-row">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 600, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span className="platform-dot" style={{ background: PLATFORM_COLORS[v.platform] }} />
                        {PLATFORM_NAMES[v.platform]}
                      </span>
                      <span className="mono text-xs" style={{ color: v.valid ? 'var(--success)' : 'var(--danger)' }}>
                        {v.charCount}/{v.maxChars} kr · Skor {v.score}
                      </span>
                    </div>
                    <div className="readiness-bar">
                      <div
                        style={{
                          width: `${v.score}%`,
                          background: v.score >= 85 ? 'var(--success)' : v.score >= 60 ? 'var(--warning)' : 'var(--danger)',
                        }}
                      />
                    </div>
                    {v.issues.map((issue, idx) => (
                      <div
                        key={idx}
                        className="text-xs"
                        style={{ color: issue.level === 'error' ? 'var(--danger)' : 'var(--warning)' }}
                      >
                        • {issue.message}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3>Yayın ve Taslak Geçmişi ({posts.length})</h3>
          <span className="text-xs text-muted">Sandbox modunda yayınlanan gönderiler açıkça etiketlenir.</span>
        </div>

        {posts.length === 0 ? (
          <div className="empty-state">
            <p className="text-sm">Henüz oluşturulan bir gönderi yok.</p>
          </div>
        ) : (
          <div className="list-stack">
            {posts.map((post) => {
              const st = STATUS_BADGE[post.status] || STATUS_BADGE.draft;
              return (
                <div key={post.id} className="card-muted" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', minWidth: 0, flex: 1 }}>
                      {post.mediaUrl && (
                        <img
                          src={post.mediaUrl}
                          alt=""
                          style={{ width: 54, height: 54, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                        />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 13.5 }}>{post.title || 'Başlıksız Gönderi'}</strong>
                          <span className={`badge ${st.cls}`}>{st.label}</span>
                          {post.campaignTag && <span className="badge badge-neutral">{post.campaignTag}</span>}
                        </div>
                        <p className="text-sm text-secondary" style={{ marginTop: 3 }}>
                          {post.masterBody.length > 160 ? `${post.masterBody.slice(0, 160)}…` : post.masterBody}
                        </p>
                        <div className="text-xs text-muted" style={{ marginTop: 4 }}>
                          {post.scheduledAt ? `Planlandı: ${formatTrDate(post.scheduledAt)}` : post.publishedAt ? `Yayınlandı: ${formatTrDate(post.publishedAt)}` : `Güncellendi: ${formatTrDate(post.updatedAt)}`}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => handleDeletePost(post.id)}
                      title="Gönderiyi Sil"
                    >
                      <IconTrash size={14} />
                    </button>
                  </div>

                  {post.targets.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {post.targets.map((t) => (
                        <div
                          key={t.id}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 7,
                            padding: '5px 9px',
                            borderRadius: 8,
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border-subtle)',
                            fontSize: 11.5,
                          }}
                        >
                          <span className="platform-dot" style={{ background: PLATFORM_COLORS[t.platform] }} />
                          <strong>{PLATFORM_NAMES[t.platform]}</strong>
                          <span className="text-muted">({t.connectionMode === 'webhook' ? 'Webhook' : 'Sandbox'})</span>
                          <span
                            className={`badge ${
                              t.status === 'published' ? 'badge-success' : t.status === 'failed' ? 'badge-danger' : 'badge-neutral'
                            }`}
                            style={{ fontSize: 10.5, padding: '1px 6px' }}
                          >
                            {t.status === 'published' ? 'Tamam' : t.status === 'failed' ? 'Hata' : 'Bekliyor'}
                          </span>
                          {t.status === 'failed' && (
                            <>
                              <span className="text-xs" style={{ color: 'var(--danger)' }}>{t.errorMessage}</span>
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                style={{ padding: '2px 7px', fontSize: 11 }}
                                disabled={retryingId === t.id}
                                onClick={() => handleRetryTarget(post.id, t.id)}
                              >
                                <IconRefresh size={12} /> Yeniden Dene
                              </button>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
