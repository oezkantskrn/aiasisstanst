import React, { useEffect, useState } from 'react';
import { apiRequest, formatCompactNumber, formatTrDate, PLATFORM_COLORS, PLATFORM_NAMES } from '../api';
import type { BrandKit, OverviewPayload, PageId } from '../types';
import { IconCalendar, IconPalette, IconSend, IconSparkles } from '../components/Icons';

interface Props {
  brandKit: BrandKit;
  onNavigate: (page: PageId) => void;
  onToast: (type: 'info' | 'success' | 'error', text: string) => void;
}

export function OverviewPage({ brandKit, onNavigate, onToast }: Props) {
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiRequest<OverviewPayload>('/api/workspace/overview')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) onToast('error', err instanceof Error ? err.message : 'Genel bakış yüklenemedi.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onToast]);

  if (loading) {
    return (
      <div className="empty-state">
        <span className="spinner" />
        <span>Çalışma alanı verileri hazırlanıyor…</span>
      </div>
    );
  }

  const s = data?.summary;
  const statsEntries = Object.entries(data?.platformStats || {});
  const maxImp = Math.max(1, ...statsEntries.map(([, v]) => v.impressions));

  return (
    <div className="page-container fade-in">
      <div className="page-header">
        <div>
          <h1>Genel Bakış</h1>
          <p className="page-subtitle">
            {brandKit.brandName} için bağlı sosyal kanallar, içerik hattı, görevler ve performans özeti.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn" onClick={() => onNavigate('studio')}>
            <IconPalette size={15} /> Görsel Tasarla
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('composer')}>
            <IconSend size={15} /> Yeni Paylaşım Oluştur
          </button>
        </div>
      </div>

      <section className="overview-banner">
        <div className="overview-banner-body">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className="badge badge-brand">{brandKit.handle}</span>
            {s && s.attentionPosts > 0 && (
              <span className="badge badge-danger">{s.attentionPosts} kısmi/hatalı gönderi</span>
            )}
            {s && s.overdueTasks > 0 && (
              <span className="badge badge-warning">{s.overdueTasks} gecikmiş görev</span>
            )}
          </div>
          <h2 className="serif" style={{ fontSize: '2rem', fontWeight: 400, lineHeight: 1.12 }}>
            Tek bir içerik fikrini saniyeler içinde tüm sosyal kanallara uyarlayın.
          </h2>
          <p className="text-secondary text-sm" style={{ maxWidth: '58ch' }}>
            Marka Hafızası’nda <strong>{s?.knowledgeDocs || 0} belge</strong> ({s?.knowledgeChunks || 0} vektör/BM25 parça) indekslendi. AI Asistan ve İçerik Editörü tüm üretimlerde bu marka tonunu kullanır.
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
            <button type="button" className="btn btn-accent btn-sm" onClick={() => onNavigate('chat')}>
              <IconSparkles size={14} /> AI Stratejist ile Sohbet
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('calendar')}>
              <IconCalendar size={14} /> Takvimi Aç
            </button>
          </div>
        </div>
        <div className="overview-banner-media">
          <img src="/assets/hero-studio.jpg" alt="İçerik üretim stüdyosu" />
        </div>
      </section>

      <div className="stats-grid">
        <div className="stat-card">
          <span className="stat-label">Aktif Sosyal Hesap</span>
          <span className="stat-value">
            {s?.activeAccounts || 0}
            <span className="text-muted" style={{ fontSize: '1rem', fontWeight: 500 }}> / {s?.totalAccounts || 0}</span>
          </span>
          <span className="stat-note">Toplam {formatCompactNumber(s?.totalFollowers || 0)} takipçi</span>
        </div>

        <div className="stat-card">
          <span className="stat-label">Yayın / Planlı Gönderi</span>
          <span className="stat-value">
            {s?.publishedPosts || 0}
            <span className="text-muted" style={{ fontSize: '1rem', fontWeight: 500 }}> / {s?.scheduledPosts || 0}</span>
          </span>
          <span className="stat-note">{s?.draftPosts || 0} taslak düzenlenmeyi bekliyor</span>
        </div>

        <div className="stat-card">
          <span className="stat-label">Bekleyen Görev</span>
          <span className="stat-value">{s?.pendingTasks || 0}</span>
          <span className="stat-note">
            {s?.overdueTasks ? `${s.overdueTasks} tanesi gecikmiş` : 'Tümü zamanında ilerliyor'}
          </span>
        </div>

        <div className="stat-card">
          <span className="stat-label">Tahmini Erişim (Sandbox)</span>
          <span className="stat-value">{formatCompactNumber(s?.simulatedImpressions || 0)}</span>
          <span className="stat-note">
            %{s?.engagementRate || 0} simüle etkileşim oranı
          </span>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div>
              <h3>Kanal Performansı ve Dağılımı</h3>
              <p className="text-xs text-muted">Sandbox yayınları için deterministik simülasyon verisi içerir.</p>
            </div>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onNavigate('accounts')}>
              Hesapları Yönet
            </button>
          </div>

          {statsEntries.length === 0 ? (
            <div className="empty-state">
              <p className="text-sm">Henüz yayınlanmış veya hedeflenmiş gönderi bulunmuyor.</p>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => onNavigate('composer')}>
                İlk Gönderiyi Oluştur
              </button>
            </div>
          ) : (
            <div className="list-stack">
              {statsEntries.map(([platform, st]) => (
                <div key={platform} className="metric-bar-row">
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600 }}>
                      <span
                        className="platform-dot"
                        style={{ background: PLATFORM_COLORS[platform] || '#0F5C52' }}
                      />
                      {PLATFORM_NAMES[platform] || platform}
                    </span>
                    <span className="text-muted mono" style={{ fontSize: 11.5 }}>
                      {st.published}/{st.targets} yayın · {formatCompactNumber(st.impressions)} erişim
                    </span>
                  </div>
                  <div className="metric-bar-track">
                    <div
                      className="metric-bar-fill"
                      style={{
                        width:
                          st.impressions === 0
                            ? '0%'
                            : `${Math.max(4, Math.round((st.impressions / maxImp) * 100))}%`,
                        background: PLATFORM_COLORS[platform] || 'var(--brand)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3>Yaklaşan Yayınlar ve Görevler</h3>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onNavigate('calendar')}>
              Tümünü Gör
            </button>
          </div>

          <div className="list-stack">
            {(data?.upcomingPosts || []).map((post) => (
              <div key={post.id} className="list-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{post.title}</div>
                  <div className="text-xs text-muted">
                    {formatTrDate(post.scheduledAt)} {post.campaignTag ? `· ${post.campaignTag}` : ''}
                  </div>
                </div>
                <span className="badge badge-brand">Planlı</span>
              </div>
            ))}

            {(data?.upcomingTasks || []).slice(0, 3).map((task) => (
              <div key={task.id} className="list-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{task.title}</div>
                  <div className="text-xs text-muted">
                    {task.dueAt ? formatTrDate(task.dueAt) : 'Tarih belirtilmedi'}
                    {task.linkedPlatform ? ` · ${PLATFORM_NAMES[task.linkedPlatform] || task.linkedPlatform}` : ''}
                  </div>
                </div>
                <span
                  className={`badge ${
                    task.priority === 'high' ? 'badge-danger' : task.priority === 'medium' ? 'badge-warning' : 'badge-neutral'
                  }`}
                >
                  {task.priority === 'high' ? 'Yüksek' : task.priority === 'medium' ? 'Orta' : 'Düşük'}
                </span>
              </div>
            ))}

            {(!data?.upcomingPosts?.length && !data?.upcomingTasks?.length) && (
              <div className="empty-state">
                <p className="text-sm">Yaklaşan planlı yayın veya açık görev yok.</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3>Son Stüdyo Aktiviteleri</h3>
          <span className="badge badge-neutral">Denetim Kaydı</span>
        </div>
        {(data?.recentLogs || []).length === 0 ? (
          <p className="text-sm text-muted">Henüz kaydedilmiş işlem yok.</p>
        ) : (
          <div className="list-stack">
            {(data?.recentLogs || []).map((log) => (
              <div key={log.id} className="list-row" style={{ padding: '9px 12px' }}>
                <div>
                  <span style={{ fontWeight: 600, fontSize: 12.5 }}>{log.details}</span>
                  <span className="text-xs text-muted mono" style={{ marginLeft: 8 }}>({log.action})</span>
                </div>
                <span className="text-xs text-muted">{formatTrDate(log.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
