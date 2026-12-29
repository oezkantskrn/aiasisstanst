import { describe, expect, it } from 'vitest';
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  maskSecret,
  parseSafeHttpUrl,
  verifyPassword,
} from '../server/security.js';
import { chunkText, tokenizeTurkish, extractTextFromBuffer } from '../server/rag.js';
import { validatePostForPlatform, buildFinalCaption } from '../server/platforms.js';

describe('Security helpers', () => {
  it('hashes and verifies passwords with random salt', () => {
    const hash1 = hashPassword('GucluParola123!');
    const hash2 = hashPassword('GucluParola123!');
    expect(hash1).not.toBe(hash2);
    expect(verifyPassword('GucluParola123!', hash1)).toBe(true);
    expect(verifyPassword('YanlisParola', hash1)).toBe(false);
  });

  it('encrypts, decrypts, and masks API secrets with AES-256-GCM', () => {
    const secret = 'sk-test-secret-key-9876543210';
    const encrypted = encryptSecret(secret);
    expect(encrypted).not.toContain(secret);
    expect(decryptSecret(encrypted)).toBe(secret);
    expect(maskSecret(secret)).toBe('sk-t••••3210');
    expect(decryptSecret('corrupt:payload:here')).toBe('');
  });

  it('accepts only http/https URLs', () => {
    expect(parseSafeHttpUrl('https://example.com/hook')?.hostname).toBe('example.com');
    expect(parseSafeHttpUrl('http://localhost:5678/webhook')?.port).toBe('5678');
    expect(parseSafeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(parseSafeHttpUrl('file:///etc/passwd')).toBeNull();
  });
});

describe('RAG Turkish tokenizer & chunker', () => {
  it('preserves Turkish characters and removes stop words', () => {
    const tokens = tokenizeTurkish('Yeni hasat Etiyopya kahveleri için güçlü bir kampanya!');
    expect(tokens).toContain('yeni');
    expect(tokens).toContain('etiyopya');
    expect(tokens).toContain('kahveleri');
    expect(tokens).toContain('güçlü');
    expect(tokens).not.toContain('için');
    expect(tokens).not.toContain('bir');
  });

  it('splits long text into overlapping chunks cleanly', () => {
    const para = 'Nitelikli kahve demleme rehberi. '.repeat(40);
    const chunks = chunkText(para, 300, 60);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks[0].length).toBeLessThanOrEqual(300);
  });

  it('extracts text from markdown and rejects unsupported binary types', () => {
    const ok = extractTextFromBuffer(Buffer.from('# Başlık\nMerhaba dünya'), 'guide.md', 'text/markdown');
    expect(ok.text).toContain('Merhaba dünya');
    const bad = extractTextFromBuffer(Buffer.from('data'), 'archive.zip', 'application/zip');
    expect(bad.error).toBeTruthy();
  });
});

describe('Platform validation & caption builder', () => {
  it('flags X character limit overflow and Instagram missing media', () => {
    const longText = 'Çok uzun bir duyuru metni. '.repeat(20);
    const xRes = validatePostForPlatform({
      platform: 'x',
      body: longText,
      hasMedia: false,
    });
    expect(xRes.valid).toBe(false);
    expect(xRes.issues.some((i) => i.code === 'CHAR_LIMIT_EXCEEDED')).toBe(true);

    const igRes = validatePostForPlatform({
      platform: 'instagram',
      body: 'Kısa güzel paylaşım #kahve',
      hasMedia: false,
    });
    expect(igRes.valid).toBe(true);
    expect(igRes.issues.some((i) => i.code === 'MEDIA_RECOMMENDED')).toBe(true);
  });

  it('avoids duplicating existing inline hashtags', () => {
    const final = buildFinalCaption('Merhaba #KavaRoastery', ['KavaRoastery', 'Kahve']);
    expect(final.match(/#KavaRoastery/gi)?.length).toBe(1);
    expect(final).toContain('#Kahve');
  });
});
