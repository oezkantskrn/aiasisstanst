import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../api';
import type { BrandKit, MediaAsset } from '../types';
import { IconDownload, IconSend, IconUpload } from '../components/Icons';

interface Props {
  brandKit: BrandKit;
  onAttachToComposer: (asset: MediaAsset) => void;
  onToast: (type: 'info' | 'success' | 'error', text: string) => void;
}

type TemplateId = 'editorial' | 'announcement' | 'quote' | 'stat' | 'offer' | 'photo';

const RATIOS = [
  { id: '1:1', label: '1:1 Kare (Instagram)', w: 1080, h: 1080 },
  { id: '4:5', label: '4:5 Dikey (IG Feed)', w: 1080, h: 1350 },
  { id: '9:16', label: '9:16 Reels / TikTok', w: 1080, h: 1920 },
  { id: '16:9', label: '16:9 YouTube / X / LI', w: 1280, h: 720 },
  { id: '2:3', label: '2:3 Pinterest Pin', w: 1000, h: 1500 },
];

const TEMPLATES: Array<{ id: TemplateId; label: string }> = [
  { id: 'editorial', label: 'Editoryal Kart' },
  { id: 'photo', label: 'Fotoğraf Kapak' },
  { id: 'announcement', label: 'Ürün Duyurusu' },
  { id: 'quote', label: 'Alıntı / İlham' },
  { id: 'stat', label: 'İstatistik Vurgu' },
  { id: 'offer', label: 'Kampanya Fırsatı' },
];

const BG_PRESETS = [
  { label: 'Orman Yeşili', primary: '#0F5C52', secondary: '#09342E', dark: true },
  { label: 'Terracotta', primary: '#C95432', secondary: '#8E351B', dark: true },
  { label: 'Sıcak Fildişi', primary: '#F7F5F0', secondary: '#E8E2D5', dark: false },
  { label: 'Antrasit', primary: '#1E2022', secondary: '#111213', dark: true },
  { label: 'Deniz Mavisi', primary: '#1E4663', secondary: '#0E2434', dark: true },
];

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

export function DesignStudioPage({ brandKit, onAttachToComposer, onToast }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [ratioId, setRatioId] = useState('1:1');
  const [template, setTemplate] = useState<TemplateId>('photo');
  const [kicker, setKicker] = useState('YENİ HASAT');
  const [headline, setHeadline] = useState('Sabah ritüelinize berrak bir başlangıç.');
  const [subtitle, setSubtitle] = useState('Etiyopya Yirgacheffe · Yasemin, bergamot ve şeftali notaları.');
  const [footer, setFooter] = useState(brandKit.handle || '@markam');
  const [ctaText, setCtaText] = useState('Detayları Keşfet');
  const [fontFamily, setFontFamily] = useState<'serif' | 'sans' | 'mono'>('serif');
  const [textAlign, setTextAlign] = useState<'left' | 'center'>('left');
  const [bgPrimary, setBgPrimary] = useState(brandKit.primaryColor || '#0F5C52');
  const [bgSecondary, setBgSecondary] = useState('#09342E');
  const [accentColor, setAccentColor] = useState(brandKit.secondaryColor || '#C95432');
  const [isDark, setIsDark] = useState(true);
  const [bgImageUrl, setBgImageUrl] = useState<string>('/assets/sample-coffee.jpg');
  const [scrimOpacity, setScrimOpacity] = useState(0.56);
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('Sosyal Medya Kampanya Tasarımı');

  const ratio = RATIOS.find((r) => r.id === ratioId) || RATIOS[0];

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { w, h } = ratio;
    canvas.width = w;
    canvas.height = h;

    // 1. Background gradient
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, bgPrimary);
    grad.addColorStop(1, bgSecondary);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 2. Background photo (cover crop)
    const img = bgImgRef.current;
    if (bgImageUrl && img && img.complete && img.naturalWidth > 0) {
      const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);

      const scrim = ctx.createLinearGradient(0, 0, 0, h);
      scrim.addColorStop(0, `rgba(12, 18, 17, ${Math.max(0.18, scrimOpacity * 0.55)})`);
      scrim.addColorStop(0.55, `rgba(12, 18, 17, ${scrimOpacity})`);
      scrim.addColorStop(1, `rgba(12, 18, 17, ${Math.min(0.92, scrimOpacity + 0.25)})`);
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, w, h);
    }

    const useLightInk = Boolean(bgImageUrl) || isDark;
    const ink = useLightInk ? '#FAF9F6' : '#141413';
    const inkSub = useLightInk ? 'rgba(250,249,246,0.82)' : 'rgba(20,20,19,0.72)';
    const pad = Math.round(w * 0.085);
    const contentW = w - pad * 2;
    const alignX = textAlign === 'center' ? w / 2 : pad;
    ctx.textAlign = textAlign;

    // Template decorative accents (subtle, editorial — never cluttered)
    if (template === 'editorial' || template === 'announcement') {
      ctx.strokeStyle = useLightInk ? 'rgba(250,249,246,0.2)' : 'rgba(20,20,19,0.14)';
      ctx.lineWidth = 2;
      ctx.strokeRect(pad * 0.6, pad * 0.6, w - pad * 1.2, h - pad * 1.2);
    }

    if (template === 'offer') {
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, 0, w, 18);
    }

    // Top kicker pill / line
    const topY = ratio.id === '9:16' ? pad * 2.1 : pad * 1.25;
    if (kicker.trim()) {
      ctx.font = `600 ${Math.round(w * 0.024)}px "Plus Jakarta Sans", sans-serif`;
      const kText = kicker.toUpperCase();
      if (template === 'announcement' || template === 'offer') {
        const tw = ctx.measureText(kText).width;
        const bx = textAlign === 'center' ? (w - tw) / 2 - 22 : pad;
        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.roundRect(bx, topY - 30, tw + 44, 48, 24);
        ctx.fill();
        ctx.fillStyle = '#FAF9F6';
        ctx.fillText(kText, textAlign === 'center' ? w / 2 : bx + 22, topY + 2);
      } else {
        ctx.fillStyle = accentColor;
        ctx.fillText(kText, alignX, topY);
      }
    }

    // Center content anchor
    const headlineSize =
      template === 'stat'
        ? Math.round(w * 0.13)
        : template === 'quote'
          ? Math.round(w * 0.072)
          : Math.round(w * 0.08);
    const fontStack =
      fontFamily === 'serif'
        ? '"Instrument Serif", Georgia, serif'
        : fontFamily === 'mono'
          ? '"JetBrains Mono", monospace'
          : '"Plus Jakarta Sans", sans-serif';

    ctx.font = `${fontFamily === 'serif' ? 400 : 700} ${headlineSize}px ${fontStack}`;
    const hLines = wrapText(ctx, headline, contentW);
    const hLineHeight = headlineSize * 1.08;

    const subSize = Math.round(w * 0.032);
    ctx.font = `400 ${subSize}px "Plus Jakarta Sans", sans-serif`;
    const sLines = wrapText(ctx, subtitle, contentW * 0.92);
    const sLineHeight = subSize * 1.42;

    const totalTextH = hLines.length * hLineHeight + 28 + sLines.length * sLineHeight;
    const bottomY = ratio.id === '9:16' ? h - pad * 2.2 : h - pad * 1.05;
    const ctaCh = Math.round(w * 0.062);
    const ctaReservedH = ctaText.trim() ? ctaCh + 76 : 48;
    const textBottomLimit = bottomY - ctaReservedH;
    const minTopY = topY + Math.round(w * 0.075);

    let cursorY =
      template === 'photo'
        ? Math.max(minTopY, textBottomLimit - totalTextH)
        : Math.max(minTopY, Math.min(textBottomLimit - totalTextH, (h - totalTextH) / 2 - 20));

    if (template === 'quote') {
      ctx.font = `400 ${Math.round(w * 0.14)}px "Instrument Serif", Georgia, serif`;
      ctx.fillStyle = accentColor;
      ctx.fillText('“', alignX, cursorY - 12);
    }

    // Headline
    ctx.font = `${fontFamily === 'serif' ? 400 : 700} ${headlineSize}px ${fontStack}`;
    ctx.fillStyle = ink;
    for (const line of hLines) {
      cursorY += hLineHeight;
      ctx.fillText(line, alignX, cursorY);
    }

    // Subtitle
    cursorY += 26;
    ctx.font = `400 ${subSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = inkSub;
    for (const line of sLines) {
      cursorY += sLineHeight;
      ctx.fillText(line, alignX, cursorY);
    }

    // Footer + CTA row
    if (ctaText.trim()) {
      ctx.font = `600 ${Math.round(w * 0.026)}px "Plus Jakarta Sans", sans-serif`;
      const cw = ctx.measureText(ctaText).width + 52;
      const ch = ctaCh;
      const cx = textAlign === 'center' ? (w - cw) / 2 : pad;
      const cy = bottomY - ch - 46;
      ctx.fillStyle = useLightInk ? '#FAF9F6' : bgPrimary;
      ctx.beginPath();
      ctx.roundRect(cx, cy, cw, ch, ch / 2);
      ctx.fill();
      ctx.fillStyle = useLightInk ? '#141413' : '#FAF9F6';
      ctx.textAlign = 'center';
      ctx.fillText(ctaText, cx + cw / 2, cy + ch / 2 + Math.round(w * 0.009));
    }

    ctx.textAlign = 'left';
    ctx.font = `600 ${Math.round(w * 0.024)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = inkSub;
    ctx.fillText(brandKit.brandName, pad, bottomY);

    ctx.textAlign = 'right';
    ctx.font = `500 ${Math.round(w * 0.022)}px "JetBrains Mono", monospace`;
    ctx.fillText(footer, w - pad, bottomY);

    // Optional safe-zone overlay for Reels / TikTok UI chrome
    if (showSafeZone) {
      ctx.save();
      ctx.strokeStyle = 'rgba(226, 133, 104, 0.9)';
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 10]);
      const szTop = h * 0.14;
      const szBottom = h * 0.18;
      ctx.strokeRect(w * 0.06, szTop, w * 0.88, h - szTop - szBottom);
      ctx.restore();
    }
  }, [
    ratio,
    template,
    kicker,
    headline,
    subtitle,
    footer,
    ctaText,
    fontFamily,
    textAlign,
    bgPrimary,
    bgSecondary,
    accentColor,
    isDark,
    bgImageUrl,
    scrimOpacity,
    showSafeZone,
    brandKit.brandName,
  ]);

  useEffect(() => {
    if (!bgImageUrl) {
      bgImgRef.current = null;
      renderCanvas();
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      bgImgRef.current = img;
      renderCanvas();
    };
    img.onerror = () => {
      bgImgRef.current = null;
      renderCanvas();
    };
    img.src = bgImageUrl;
  }, [bgImageUrl, renderCanvas]);

  useEffect(() => {
    renderCanvas();
  }, [renderCanvas]);

  const handleLocalUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setBgImageUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const prevSafe = showSafeZone;
    if (prevSafe) {
      setShowSafeZone(false);
    }
    requestAnimationFrame(() => {
      const link = document.createElement('a');
      link.download = `aiasist-${ratio.id.replace(':', 'x')}-${Date.now()}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      if (prevSafe) setShowSafeZone(true);
      onToast('success', 'PNG görsel indirildi.');
    });
  };

  const handleSaveAndAttach = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSaving(true);
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const res = await apiRequest<{ asset: MediaAsset }>('/api/media/canvas', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim() || headline.slice(0, 40) || 'Stüdyo Tasarımı',
          dataUrl,
          width: ratio.w,
          height: ratio.h,
          aspectRatio: ratio.id,
        }),
      });
      onAttachToComposer(res.asset);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Görsel kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  };

  const applyBrandKit = () => {
    setBgPrimary(brandKit.primaryColor);
    setAccentColor(brandKit.secondaryColor);
    setFooter(brandKit.handle);
    setIsDark(true);
    onToast('success', `${brandKit.brandName} marka kiti uygulandı.`);
  };

  return (
    <div className="page-container fade-in">
      <div className="page-header">
        <div>
          <h1>Açık Tasarım Stüdyosu</h1>
          <p className="page-subtitle">
            Harici ücretli araca ihtiyaç duymadan platform oranlarına uygun görseller tasarlayın, PNG olarak indirin veya doğrudan paylaşım editörüne bağlayın.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn" onClick={applyBrandKit}>
            Marka Kitini Uygula
          </button>
          <button type="button" className="btn" onClick={handleDownload}>
            <IconDownload size={15} /> PNG İndir
          </button>
          <button type="button" id="btn-studio-attach" className="btn btn-primary" onClick={handleSaveAndAttach} disabled={saving}>
            {saving ? <span className="spinner" /> : <IconSend size={15} />}
            Kaydet & Paylaşıma Ekle
          </button>
        </div>
      </div>

      <div className="studio-layout">
        <div className="card studio-controls">
          <div className="field">
            <label htmlFor="studio-ratio">Platform Formatı & Oran</label>
            <select
              id="studio-ratio"
              className="select"
              value={ratioId}
              onChange={(e) => setRatioId(e.target.value)}
            >
              {RATIOS.map((r) => (
                <option key={r.id} value={r.id}>{r.label} — {r.w}×{r.h}</option>
              ))}
            </select>
          </div>

          <div className="field">
            <span className="field-label">Şablon</span>
            <div className="template-grid">
              {TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`template-btn ${template === t.id ? 'active' : ''}`}
                  onClick={() => setTemplate(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor="studio-title">Kayıt Adı</label>
            <input id="studio-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          <div className="field">
            <label htmlFor="studio-kicker">Üst Etiket</label>
            <input id="studio-kicker" className="input" value={kicker} onChange={(e) => setKicker(e.target.value)} />
          </div>

          <div className="field">
            <label htmlFor="studio-headline">Ana Başlık</label>
            <textarea id="studio-headline" className="textarea" rows={2} value={headline} onChange={(e) => setHeadline(e.target.value)} />
          </div>

          <div className="field">
            <label htmlFor="studio-subtitle">Alt Metin</label>
            <textarea id="studio-subtitle" className="textarea" rows={2} value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="studio-cta">Aksiyon Butonu</label>
              <input id="studio-cta" className="input" value={ctaText} onChange={(e) => setCtaText(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="studio-footer">Kullanıcı Adı</label>
              <input id="studio-footer" className="input" value={footer} onChange={(e) => setFooter(e.target.value)} />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="studio-font">Yazı Tipi</label>
              <select id="studio-font" className="select" value={fontFamily} onChange={(e) => setFontFamily(e.target.value as 'serif' | 'sans' | 'mono')}>
                <option value="serif">Instrument Serif</option>
                <option value="sans">Plus Jakarta Sans</option>
                <option value="mono">JetBrains Mono</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="studio-align">Hizalama</label>
              <select id="studio-align" className="select" value={textAlign} onChange={(e) => setTextAlign(e.target.value as 'left' | 'center')}>
                <option value="left">Sola Yaslı</option>
                <option value="center">Ortala</option>
              </select>
            </div>
          </div>

          <div className="field">
            <span className="field-label">Renk Paleti</span>
            <div className="swatch-row">
              {BG_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className={`swatch-btn ${bgPrimary === preset.primary ? 'active' : ''}`}
                  style={{ background: preset.primary }}
                  title={preset.label}
                  onClick={() => {
                    setBgPrimary(preset.primary);
                    setBgSecondary(preset.secondary);
                    setIsDark(preset.dark);
                  }}
                />
              ))}
              <input
                type="color"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                title="Vurgu rengi"
                style={{ width: 32, height: 32, border: 'none', background: 'none', padding: 0, cursor: 'pointer' }}
              />
            </div>
          </div>

          <div className="field">
            <span className="field-label">Arka Plan Fotoğrafı</span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm" onClick={() => setBgImageUrl('')}>Düz Renk</button>
              <button type="button" className="btn btn-sm" onClick={() => setBgImageUrl('/assets/sample-coffee.jpg')}>Kahve</button>
              <button type="button" className="btn btn-sm" onClick={() => setBgImageUrl('/assets/sample-creator.jpg')}>Stüdyo</button>
              <button type="button" className="btn btn-sm" onClick={() => setBgImageUrl('/assets/hero-studio.jpg')}>Flatlay</button>
              <button type="button" className="btn btn-sm" onClick={() => fileInputRef.current?.click()}>
                <IconUpload size={13} /> Yükle
              </button>
              <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={handleLocalUpload} />
            </div>
            {bgImageUrl && (
              <div style={{ marginTop: 8 }}>
                <label className="text-xs text-muted" htmlFor="studio-scrim">
                  Karartma Katmanı: %{Math.round(scrimOpacity * 100)}
                </label>
                <input
                  id="studio-scrim"
                  type="range"
                  min={0.1}
                  max={0.85}
                  step={0.02}
                  value={scrimOpacity}
                  onChange={(e) => setScrimOpacity(Number(e.target.value))}
                  style={{ width: '100%' }}
                />
              </div>
            )}
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={showSafeZone}
              onChange={(e) => setShowSafeZone(e.target.checked)}
            />
            Reels / TikTok güvenli alan rehberini göster
          </label>
        </div>

        <div className="studio-stage">
          <div className="canvas-wrapper">
            <canvas ref={canvasRef} aria-label="Sosyal medya tasarım tuvali" />
          </div>
          <div className="text-xs text-muted mono">
            Çözünürlük: {ratio.w} × {ratio.h} px · PNG dışa aktarıma hazır
          </div>
        </div>
      </div>
    </div>
  );
}
