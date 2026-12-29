import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest, formatTrDate } from '../api';
import type { KnowledgeDoc, MediaAsset, RagCitation } from '../types';
import { IconImage, IconSearch, IconTrash, IconUpload } from '../components/Icons';

interface Props {
  onUseMedia: (asset: MediaAsset) => void;
  onToast: (type: 'info' | 'success' | 'error', text: string) => void;
}

export function KnowledgePage({ onUseMedia, onToast }: Props) {
  const [tab, setTab] = useState<'docs' | 'media'>('docs');
  const [docs, setDocs] = useState<KnowledgeDoc[]>([]);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(true);

  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState('marka');
  const [docContent, setDocContent] = useState('');
  const [adding, setAdding] = useState(false);

  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<RagCitation[] | null>(null);
  const [selectedChunks, setSelectedChunks] = useState<{ title: string; chunks: Array<{ id: string; index: number; content: string }> } | null>(null);

  const docFileRef = useRef<HTMLInputElement | null>(null);
  const mediaFileRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    try {
      const [dRes, mRes] = await Promise.all([
        apiRequest<{ documents: KnowledgeDoc[] }>('/api/knowledge'),
        apiRequest<{ assets: MediaAsset[] }>('/api/media'),
      ]);
      setDocs(dRes.documents);
      setAssets(mRes.assets);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Kütüphane yüklenemedi.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAddText = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdding(true);
    try {
      const res = await apiRequest<{ document: KnowledgeDoc }>('/api/knowledge/text', {
        method: 'POST',
        body: JSON.stringify({ title: docTitle, content: docContent, category: docCategory }),
      });
      setDocs((prev) => [res.document, ...prev]);
      setDocTitle('');
      setDocContent('');
      onToast('success', `Belge eklendi ve ${res.document.chunkCount} parçaya indekslendi.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Belge eklenemedi.');
    } finally {
      setAdding(false);
    }
  };

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    form.append('category', docCategory);
    try {
      const res = await apiRequest<{ document: KnowledgeDoc }>('/api/knowledge/upload', {
        method: 'POST',
        body: form,
      });
      setDocs((prev) => [res.document, ...prev]);
      onToast('success', `${file.name} indekslendi (${res.document.chunkCount} parça).`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Dosya yüklenemedi.');
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    form.append('title', file.name.replace(/\.[^.]+$/, ''));
    try {
      const res = await apiRequest<{ asset: MediaAsset }>('/api/media/upload', {
        method: 'POST',
        body: form,
      });
      setAssets((prev) => [res.asset, ...prev]);
      onToast('success', 'Görsel medya kütüphanesine eklendi.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Görsel yüklenemedi.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    try {
      const res = await apiRequest<{ results: RagCitation[] }>('/api/knowledge/search', {
        method: 'POST',
        body: JSON.stringify({ query }),
      });
      setSearchResults(res.results);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Arama başarısız.');
    }
  };

  const inspectDoc = async (doc: KnowledgeDoc) => {
    try {
      const res = await apiRequest<{ chunks: Array<{ id: string; index: number; content: string }> }>(
        `/api/knowledge/${doc.id}/chunks`,
      );
      setSelectedChunks({ title: doc.title, chunks: res.chunks });
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Parçalar yüklenemedi.');
    }
  };

  const deleteDoc = async (id: string) => {
    try {
      await apiRequest(`/api/knowledge/${id}`, { method: 'DELETE' });
      setDocs((prev) => prev.filter((d) => d.id !== id));
      onToast('info', 'Belge silindi.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Belge silinemedi.');
    }
  };

  const deleteMedia = async (id: string) => {
    try {
      await apiRequest(`/api/media/${id}`, { method: 'DELETE' });
      setAssets((prev) => prev.filter((a) => a.id !== id));
      onToast('info', 'Görsel silindi.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Görsel silinemedi.');
    }
  };

  if (loading) {
    return <div className="empty-state"><span className="spinner" /><span>Marka hafızası yükleniyor…</span></div>;
  }

  return (
    <div className="page-container fade-in">
      <div className="page-header">
        <div>
          <h1>Marka Hafızası (RAG) & Medya Kütüphanesi</h1>
          <p className="page-subtitle">
            Marka kılavuzu, ürün kataloğu ve SSS belgelerini yükleyin. AI Asistan ve İçerik Üretici Türkçe BM25 eşleştirmeyle bu bilgileri kaynak gösterir.
          </p>
        </div>
        <div className="tabs">
          <button type="button" className={`tab-btn ${tab === 'docs' ? 'active' : ''}`} onClick={() => setTab('docs')}>
            Belgeler ({docs.length})
          </button>
          <button type="button" className={`tab-btn ${tab === 'media' ? 'active' : ''}`} onClick={() => setTab('media')}>
            Medya Kütüphanesi ({assets.length})
          </button>
        </div>
      </div>

      {tab === 'docs' ? (
        <>
          <div className="grid-2">
            <form className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} onSubmit={handleAddText}>
              <div className="card-header" style={{ marginBottom: 0 }}>
                <h3>Yeni Marka Belgesi Ekle</h3>
                <button type="button" className="btn btn-sm" onClick={() => docFileRef.current?.click()}>
                  <IconUpload size={13} /> Dosya Yükle
                </button>
                <input
                  ref={docFileRef}
                  type="file"
                  accept=".txt,.md,.csv,.json,.html,.pdf"
                  hidden
                  onChange={handleUploadDoc}
                />
              </div>

              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="rag-title">Belge Başlığı</label>
                  <input id="rag-title" className="input" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="Örn. 2026 Kampanya Kuralları" required />
                </div>
                <div className="field">
                  <label htmlFor="rag-cat">Kategori</label>
                  <select id="rag-cat" className="select" value={docCategory} onChange={(e) => setDocCategory(e.target.value)}>
                    <option value="marka">Marka Dili</option>
                    <option value="urun">Ürün / Hizmet</option>
                    <option value="sss">SSS</option>
                    <option value="kampanya">Kampanya Brief</option>
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="rag-content">İçerik (Dosya: .txt, .md, .csv, .json, metin .pdf)</label>
                <textarea id="rag-content" className="textarea" rows={5} value={docContent} onChange={(e) => setDocContent(e.target.value)} placeholder="AI'ın referans almasını istediğiniz ürün bilgileri, fiyatlar, ton kuralları…" required />
              </div>

              <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} disabled={adding}>
                {adding ? <span className="spinner" /> : 'İndeksle & Kaydet'}
              </button>
            </form>

            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h3>RAG Arama / Bağlam Testi</h3>
              <p className="text-xs text-muted">Bir soru yazarak AI’ın hangi belge parçalarını çekeceğini önceden doğrulayın.</p>
              <form style={{ display: 'flex', gap: 8 }} onSubmit={handleSearch}>
                <input
                  id="rag-search-input"
                  className="input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Örn. Yirgacheffe fiyatı nedir?"
                />
                <button type="submit" className="btn btn-accent">
                  <IconSearch size={14} /> Ara
                </button>
              </form>

              {searchResults !== null && (
                <div className="list-stack" style={{ maxHeight: 250, overflowY: 'auto' }}>
                  {searchResults.length === 0 ? (
                    <p className="text-sm text-muted">Bu sorguyla eşleşen parça bulunamadı.</p>
                  ) : (
                    searchResults.map((r) => (
                      <div key={r.chunkId} className="card-muted" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                          <strong>{r.docTitle}</strong>
                          <span className="badge badge-brand mono">skor: {r.score}</span>
                        </div>
                        <p className="text-xs text-secondary">{r.snippet}</p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3>İndekslenmiş Belgeler</h3>
            </div>
            {docs.length === 0 ? (
              <div className="empty-state"><p className="text-sm">Henüz belge eklenmedi.</p></div>
            ) : (
              <div className="list-stack">
                {docs.map((d) => (
                  <div key={d.id} className="list-row">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 13.5 }}>{d.title}</strong>
                        <span className="badge badge-neutral">
                          {d.category === 'marka'
                            ? 'Marka Dili'
                            : d.category === 'urun'
                              ? 'Ürün / Hizmet'
                              : d.category === 'sss'
                                ? 'SSS'
                                : d.category === 'kampanya'
                                  ? 'Kampanya'
                                  : d.category}
                        </span>
                        <span className="badge badge-brand">{d.chunkCount} parça</span>
                      </div>
                      <div className="text-xs text-muted" style={{ marginTop: 3 }}>
                        {d.filename} · {d.charCount.toLocaleString('tr-TR')} karakter · {formatTrDate(d.createdAt, false)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-sm" onClick={() => inspectDoc(d)}>Parçaları Gör</button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => deleteDoc(d.id)}>
                        <IconTrash size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h3>Medya Kütüphanesi</h3>
              <p className="text-xs text-muted">Yüklenen görseller ve Tasarım Stüdyosu çıktıları burada toplanır.</p>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => mediaFileRef.current?.click()}>
              <IconImage size={15} /> Görsel Yükle
            </button>
            <input ref={mediaFileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={handleUploadMedia} />
          </div>

          {assets.length === 0 ? (
            <div className="empty-state"><p className="text-sm">Henüz medya dosyası yok.</p></div>
          ) : (
            <div className="media-gallery-grid">
              {assets.map((asset) => (
                <div key={asset.id} className="media-card">
                  <img src={asset.url} alt={asset.title} />
                  <div className="media-card-body">
                    <strong style={{ fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {asset.title}
                    </strong>
                    <div className="text-xs text-muted">
                      {asset.aspectRatio || 'oto'} · {asset.source === 'studio' ? 'Stüdyo' : asset.source === 'sample' ? 'Örnek' : 'Yükleme'}
                    </div>
                    <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                      <button type="button" className="btn btn-sm btn-primary" style={{ flex: 1 }} onClick={() => onUseMedia(asset)}>
                        Kullan
                      </button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => deleteMedia(asset.id)}>
                        <IconTrash size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {selectedChunks && (
        <div className="modal-overlay" onClick={() => setSelectedChunks(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 680 }}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <h2>{selectedChunks.title}</h2>
              <button type="button" className="btn btn-sm" onClick={() => setSelectedChunks(null)}>Kapat</button>
            </div>
            <div className="list-stack">
              {selectedChunks.chunks.map((c) => (
                <div key={c.id} className="card-muted">
                  <div className="badge badge-neutral mono" style={{ marginBottom: 6 }}>Parça #{c.index + 1}</div>
                  <p className="text-sm" style={{ whiteSpace: 'pre-wrap' }}>{c.content}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
