import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { logAudit, safeJsonParse } from './db.js';
import {
  PLATFORMS,
  isValidPlatform,
  validatePostForPlatform,
  type PlatformId,
} from './platforms.js';
import { decryptSecret, isPrivateOrMetadataHost, parseSafeHttpUrl } from './security.js';

export interface TargetMetrics {
  simulated: boolean;
  impressions: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
}

function deterministicScore(seedStr: string, max: number, min: number): number {
  const hash = crypto.createHash('sha256').update(seedStr).digest();
  const num = hash.readUInt32BE(0);
  return min + (num % Math.max(1, max - min + 1));
}

export function buildSimulatedMetrics(
  platform: PlatformId,
  seed: string,
  followersCount: number,
  hasMedia: boolean,
  readinessScore: number,
): TargetMetrics {
  const baseReachFactor =
    platform === 'tiktok' ? 0.36 : platform === 'instagram' ? 0.24 : platform === 'x' ? 0.19 : 0.16;
  const mediaBoost = hasMedia ? 1.38 : 0.85;
  const scoreBoost = 0.7 + (readinessScore / 100) * 0.6;
  const baseFollowers = Math.max(1200, followersCount);
  const rawImpressions = Math.round(baseFollowers * baseReachFactor * mediaBoost * scoreBoost);
  const jitter = deterministicScore(seed, 125, 80) / 100;
  const impressions = Math.max(180, Math.round(rawImpressions * jitter));
  const likes = Math.max(8, Math.round(impressions * (deterministicScore(`${seed}:l`, 75, 28) / 1000)));
  const comments = Math.max(1, Math.round(likes * (deterministicScore(`${seed}:c`, 14, 4) / 100)));
  const shares = Math.max(1, Math.round(likes * (deterministicScore(`${seed}:s`, 18, 5) / 100)));
  const saves = Math.max(1, Math.round(likes * (deterministicScore(`${seed}:v`, 26, 7) / 100)));
  return {
    simulated: true,
    impressions,
    likes,
    comments,
    shares,
    saves,
  };
}

export async function publishPostTargets(
  db: DatabaseSync,
  userId: string,
  postId: string,
  onlyTargetIds?: string[],
): Promise<{
  status: 'published' | 'partial' | 'failed';
  targets: Array<Record<string, unknown>>;
}> {
  const post = db
    .prepare(`SELECT * FROM posts WHERE id = ? AND user_id = ?`)
    .get(postId, userId) as Record<string, unknown> | undefined;

  if (!post) throw new Error('Gönderi bulunamadı.');

  const allTargets = db
    .prepare(
      `SELECT pt.*, sa.account_name, sa.handle, sa.followers_count, sa.connection_mode,
              sa.webhook_url, sa.encrypted_token, sa.status AS account_status
       FROM post_targets pt
       JOIN social_accounts sa ON sa.id = pt.account_id
       WHERE pt.post_id = ? AND sa.user_id = ?`,
    )
    .all(postId, userId) as Array<Record<string, unknown>>;

  const targetsToRun = onlyTargetIds
    ? allTargets.filter((t) => onlyTargetIds.includes(String(t.id)))
    : allTargets.filter((t) => String(t.status) !== 'published');

  if (targetsToRun.length === 0) {
    return { status: (post.status as 'published' | 'partial' | 'failed') || 'published', targets: allTargets };
  }

  const hashtags = safeJsonParse<string[]>(post.hashtags as string | undefined, []);
  const hasMedia = Boolean(post.media_url);
  const mediaRatio = post.media_ratio ? String(post.media_ratio) : null;
  const now = new Date().toISOString();

  const updateTarget = db.prepare(
    `UPDATE post_targets
     SET status = ?, remote_post_id = ?, remote_url = ?, error_message = ?,
         metrics_json = ?, published_at = ?, attempts = attempts + 1
     WHERE id = ?`,
  );

  for (const target of targetsToRun) {
    const targetId = String(target.id);
    const platformRaw = String(target.platform);
    const platform: PlatformId = isValidPlatform(platformRaw) ? platformRaw : 'instagram';
    const spec = PLATFORMS[platform];
    const body = String(target.adapted_body || post.master_body || '');
    const title = String(target.adapted_title || post.title || '');
    const accountStatus = String(target.account_status || 'active');
    const mode = String(target.connection_mode || 'sandbox');

    if (accountStatus === 'paused') {
      updateTarget.run(
        'failed',
        null,
        null,
        `${spec.name} hesabı (${target.handle}) duraklatılmış durumda. Hesabı etkinleştirip tekrar deneyin.`,
        '{}',
        null,
        targetId,
      );
      continue;
    }

    if (accountStatus === 'expired') {
      updateTarget.run(
        'failed',
        null,
        null,
        `${spec.name} bağlantı anahtarının süresi dolmuş. Sosyal Hesaplar sayfasından yenileyin.`,
        '{}',
        null,
        targetId,
      );
      continue;
    }

    const hasAdaptedBody =
      Boolean(target.adapted_body) && String(target.adapted_body).trim() !== String(post.master_body || '').trim();
    const validation = validatePostForPlatform({
      platform,
      title,
      body,
      hashtags: hasAdaptedBody ? [] : hashtags,
      hasMedia,
      mediaRatio,
    });

    if (!validation.valid) {
      const firstErr = validation.issues.find((i) => i.level === 'error')?.message || 'Doğrulama hatası.';
      updateTarget.run('failed', null, null, firstErr, '{}', null, targetId);
      continue;
    }

    if (mode === 'webhook') {
      const webhookUrl = String(target.webhook_url || '').trim();
      const parsedUrl = parseSafeHttpUrl(webhookUrl);
      if (!parsedUrl || isPrivateOrMetadataHost(parsedUrl.hostname)) {
        updateTarget.run(
          'failed',
          null,
          null,
          'Geçerli bir webhook URL adresi yapılandırılmamış (https:// önerilir).',
          '{}',
          null,
          targetId,
        );
        continue;
      }

      try {
        const bearerToken = decryptSecret(String(target.encrypted_token || ''));
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const res = await fetch(parsedUrl.toString(), {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            event: 'aiasist.publish',
            postId,
            platform,
            account: {
              id: target.account_id,
              name: target.account_name,
              handle: target.handle,
            },
            content: {
              title,
              body,
              hashtags,
              mediaUrl: post.media_url || null,
            },
            timestamp: now,
          }),
        });
        clearTimeout(timer);

        if (!res.ok) {
          updateTarget.run(
            'failed',
            null,
            null,
            `Webhook endpoint HTTP ${res.status} hatası döndürdü.`,
            '{}',
            null,
            targetId,
          );
          continue;
        }

        const remoteId = `wh_${crypto.randomBytes(5).toString('hex')}`;
        updateTarget.run(
          'published',
          remoteId,
          webhookUrl,
          null,
          JSON.stringify({
            simulated: false,
            impressions: 0,
            likes: 0,
            comments: 0,
            shares: 0,
            saves: 0,
          }),
          now,
          targetId,
        );
      } catch (err) {
        updateTarget.run(
          'failed',
          null,
          null,
          `Webhook bağlantı hatası: ${err instanceof Error ? err.message : 'Bilinmeyen hata'}`,
          '{}',
          null,
          targetId,
        );
      }
      continue;
    }

    // Sandbox simulated publish (clearly labeled simulated: true)
    const remoteId = `${platform}_${crypto.randomBytes(5).toString('hex')}`;
    const cleanHandle = String(target.handle || 'markam').replace(/^@+/, '');
    const remoteUrl = `${spec.baseUrl}/${cleanHandle}/post/${remoteId}`;
    const metrics = buildSimulatedMetrics(
      platform,
      `${postId}:${targetId}`,
      Number(target.followers_count || 0),
      hasMedia,
      validation.score,
    );
    updateTarget.run(
      'published',
      remoteId,
      remoteUrl,
      null,
      JSON.stringify(metrics),
      now,
      targetId,
    );
  }

  const updatedTargets = db
    .prepare(
      `SELECT pt.*, sa.account_name, sa.handle, sa.connection_mode
       FROM post_targets pt
       JOIN social_accounts sa ON sa.id = pt.account_id
       WHERE pt.post_id = ?`,
    )
    .all(postId) as Array<Record<string, unknown>>;

  const successCount = updatedTargets.filter((t) => String(t.status) === 'published').length;
  const failCount = updatedTargets.filter((t) => String(t.status) === 'failed').length;

  let finalStatus: 'published' | 'partial' | 'failed';
  if (successCount > 0 && failCount === 0) finalStatus = 'published';
  else if (successCount > 0 && failCount > 0) finalStatus = 'partial';
  else finalStatus = 'failed';

  db.prepare(
    `UPDATE posts SET status = ?, published_at = ?, updated_at = ? WHERE id = ?`,
  ).run(finalStatus, successCount > 0 ? now : null, now, postId);

  logAudit(
    db,
    userId,
    'post.publish',
    'post',
    postId,
    `Durum: ${finalStatus} (${successCount} başarılı, ${failCount} başarısız)`,
  );

  return { status: finalStatus, targets: updatedTargets };
}

export async function runDueScheduledPosts(db: DatabaseSync): Promise<number> {
  const now = new Date().toISOString();
  const due = db
    .prepare(
      `SELECT id, user_id FROM posts WHERE status = 'scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= ?`,
    )
    .all(now) as Array<{ id: string; user_id: string }>;

  let count = 0;
  for (const row of due) {
    try {
      await publishPostTargets(db, row.user_id, row.id);
      count += 1;
    } catch {
      // isolated per-post error
    }
  }
  return count;
}
