import React from 'react';
import { PLATFORM_COLORS, PLATFORM_NAMES } from '../api';
import type { PlatformId } from '../types';

interface Props {
  platform: PlatformId;
  accountName: string;
  handle: string;
  title?: string;
  body: string;
  hashtags: string[];
  usingVariant?: boolean;
  mediaUrl?: string | null;
}

export function PostPreview({
  platform,
  accountName,
  handle,
  title,
  body,
  hashtags,
  usingVariant = false,
  mediaUrl,
}: Props) {
  const color = PLATFORM_COLORS[platform] || '#0F5C52';
  const name = PLATFORM_NAMES[platform] || platform;
  const inlineTags = (body.match(/#[\p{L}\p{N}_]+/gu) || []).map((t) => t.toLowerCase());
  const extraTags = usingVariant
    ? []
    : hashtags
        .map((h) => (h.startsWith('#') ? h : `#${h}`))
        .filter((t) => !inlineTags.includes(t.toLowerCase()));
  const displayBody = [body.trim(), extraTags.join(' ')].filter(Boolean).join('\n\n');
  const avatarText = (accountName || 'M').slice(0, 1).toUpperCase();

  return (
    <div className="preview-frame">
      <div className="preview-header">
        <div className="preview-author">
          <div className="preview-avatar" style={{ background: color }}>
            {avatarText}
          </div>
          <div>
            <div style={{ fontWeight: 600, fontSize: 13 }}>{accountName || 'Marka Hesabı'}</div>
            <div className="text-xs text-muted">{handle || '@markam'} · Şimdi</div>
          </div>
        </div>
        <span className="platform-chip">
          <span className="platform-dot" style={{ background: color }} />
          {name}
        </span>
      </div>

      {mediaUrl && (
        <img src={mediaUrl} alt="Gönderi önizleme görseli" className="preview-image" />
      )}

      <div className="preview-body">
        {title && (platform === 'youtube' || platform === 'pinterest' || platform === 'linkedin') && (
          <div style={{ fontWeight: 700, marginBottom: 6, fontSize: 14.5 }}>{title}</div>
        )}
        {displayBody || (
          <span className="text-muted">Gönderi metninizi yazdıkça canlı önizleme burada güncellenir.</span>
        )}
      </div>

      <div className="preview-footer">
        <span>Beğen</span>
        <span>Yorum Yap</span>
        <span>Paylaş</span>
        {(platform === 'instagram' || platform === 'tiktok' || platform === 'pinterest') && (
          <span style={{ marginLeft: 'auto' }}>Kaydet</span>
        )}
      </div>
    </div>
  );
}
