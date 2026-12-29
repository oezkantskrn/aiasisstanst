import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runSchema, setDbForTests } from '../server/db.js';
import { createApp } from '../server/app.js';
import { resetCachedSecretForTests } from '../server/config.js';
import { runDueScheduledPosts } from '../server/publishers.js';

let tmpDir: string;
let db: DatabaseSync;
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiasist-test-'));
  process.env.DATA_DIR = tmpDir;
  process.env.SESSION_SECRET = 'test-secret-key-at-least-32-chars-long!';
  resetCachedSecretForTests();
  db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  runSchema(db);
  setDbForTests(db);
  app = createApp();
});

afterAll(() => {
  setDbForTests(null);
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('API integration: auth, isolation, RAG, publishing, AI chat, sessions', () => {
  const agentA = () => request.agent(app);

  it('rejects unauthenticated access to protected routes', async () => {
    const res = await request(app).get('/api/accounts');
    expect(res.status).toBe(401);
  });

  it('signs up user, creates isolated session, prevents duplicate email, and manages multi-session', async () => {
    const a1 = agentA();
    const signup = await a1.post('/api/auth/signup').send({
      name: 'Ayşe Yılmaz',
      email: 'ayse@marka.test',
      password: 'Password123',
    });
    expect(signup.status).toBe(201);
    expect(signup.body.user.email).toBe('ayse@marka.test');

    const dup = await request(app).post('/api/auth/signup').send({
      name: 'Başka',
      email: 'ayse@marka.test',
      password: 'Password123',
    });
    expect(dup.status).toBe(409);

    // Second login session for the same user
    const a2 = agentA();
    const login2 = await a2.post('/api/auth/login').send({
      email: 'ayse@marka.test',
      password: 'Password123',
    });
    expect(login2.status).toBe(200);

    const sessions = await a1.get('/api/auth/sessions');
    expect(sessions.status).toBe(200);
    expect(sessions.body.sessions.length).toBe(2);

    const revoke = await a1.post('/api/auth/sessions/revoke-others');
    expect(revoke.body.revokedCount).toBe(1);

    const afterRevoke = await a2.get('/api/accounts');
    expect(afterRevoke.status).toBe(401);
  });

  it('enforces cross-user tenant isolation on accounts and posts', async () => {
    const alice = agentA();
    await alice.post('/api/auth/login').send({ email: 'ayse@marka.test', password: 'Password123' });

    const bob = agentA();
    await bob.post('/api/auth/signup').send({
      name: 'Mehmet Kaya',
      email: 'mehmet@rakip.test',
      password: 'Password123',
    });

    const ig = await alice.post('/api/accounts').send({
      platform: 'instagram',
      accountName: 'Ayşe IG',
      handle: 'aysemarka',
      followersCount: 12000,
    });
    expect(ig.status).toBe(201);
    const accId = ig.body.account.id;

    // Bob cannot see or delete Alice's account
    const bobList = await bob.get('/api/accounts');
    expect(bobList.body.accounts.length).toBe(0);

    const bobDel = await bob.delete(`/api/accounts/${accId}`);
    expect(bobDel.status).toBe(404);
  });

  it('publishes multi-platform post with partial failure isolation and retry', async () => {
    const client = agentA();
    await client.post('/api/auth/login').send({ email: 'ayse@marka.test', password: 'Password123' });

    const xAcc = await client.post('/api/accounts').send({
      platform: 'x',
      accountName: 'Ayşe X',
      handle: 'aysemarka_x',
      followersCount: 5000,
    });
    const accList = await client.get('/api/accounts');
    const igAcc = accList.body.accounts.find((a: { platform: string }) => a.platform === 'instagram');

    // Text > 280 chars: Instagram succeeds, X fails cleanly (status = 'partial')
    const longText = 'Sürdürülebilir moda koleksiyonumuz yayında! '.repeat(9);
    const postRes = await client.post('/api/posts').send({
      title: 'Yeni Koleksiyon',
      masterBody: longText,
      hashtags: ['Moda', 'Sürdürülebilir'],
      accountIds: [igAcc.id, xAcc.body.account.id],
      action: 'publish',
    });

    expect(postRes.status).toBe(201);
    expect(postRes.body.post.status).toBe('partial');

    const failedTarget = postRes.body.post.targets.find((t: { status: string }) => t.status === 'failed');
    expect(failedTarget.platform).toBe('x');

    // Retry failed X target with shortened text
    const retryRes = await client
      .post(`/api/posts/${postRes.body.post.id}/targets/${failedTarget.id}/retry`)
      .send({ adaptedBody: 'Yeni koleksiyon yayında! #Moda' });
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.post.status).toBe('published');
  });

  it('indexes RAG brand documents, retrieves matches, and adapts captions', async () => {
    const client = agentA();
    await client.post('/api/auth/login').send({ email: 'ayse@marka.test', password: 'Password123' });

    const doc = await client.post('/api/knowledge/text').send({
      title: 'Fiyat ve Kargo Bilgisi',
      category: 'urun',
      content: 'Organik keten gömlek fiyatımız 1450 TL olup tüm Türkiye siparişlerinde aynı gün ücretsiz kargo sunuyoruz.',
    });
    expect(doc.status).toBe(201);
    expect(doc.body.document.chunkCount).toBeGreaterThanOrEqual(1);

    const search = await client.post('/api/knowledge/search').send({ query: 'keten gömlek fiyatı nedir' });
    expect(search.status).toBe(200);
    expect(search.body.results.length).toBeGreaterThan(0);
    expect(search.body.results[0].docTitle).toBe('Fiyat ve Kargo Bilgisi');

    const adapt = await client.post('/api/posts/adapt').send({
      topic: 'Organik keten gömlek kampanyası',
      platforms: ['instagram', 'x', 'linkedin'],
    });
    expect(adapt.status).toBe(200);
    expect(adapt.body.variants.x.body.length).toBeLessThanOrEqual(280);
    expect(adapt.body.citations.length).toBeGreaterThan(0);
  });

  it('masks encrypted AI API keys and streams SSE chat replies', async () => {
    const client = agentA();
    await client.post('/api/auth/login').send({ email: 'ayse@marka.test', password: 'Password123' });

    const saveAi = await client.put('/api/workspace/ai-settings').send({
      provider: 'local',
      model: 'aiasist-local-v1',
      apiKey: 'AIzaSyFakeKeyForEncryptionTest9999',
    });
    expect(saveAi.status).toBe(200);
    expect(saveAi.body.settings.hasApiKey).toBe(true);
    expect(saveAi.body.settings.apiKeyPreview).not.toContain('FakeKey');

    const conv = await client.post('/api/chat/conversations').send({ title: 'Test Sohbet' });
    const stream = await client
      .post(`/api/chat/conversations/${conv.body.conversation.id}/stream`)
      .send({ content: 'Organik keten gömlek fiyatı nedir?' });
    expect(stream.status).toBe(200);
    expect(stream.text).toContain('event: token');
    expect(stream.text).toContain('event: done');
  });

  it('runs due scheduled posts automatically via background worker', async () => {
    const client = agentA();
    await client.post('/api/auth/login').send({ email: 'ayse@marka.test', password: 'Password123' });
    const accs = await client.get('/api/accounts');
    const igAcc = accs.body.accounts.find((a: { platform: string }) => a.platform === 'instagram');

    const futureIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const sched = await client.post('/api/posts').send({
      title: 'Zamanlı Paylaşım',
      masterBody: 'Planlanan test paylaşımı.',
      accountIds: [igAcc.id],
      action: 'schedule',
      scheduledAt: futureIso,
    });
    expect(sched.body.post.status).toBe('scheduled');

    // Move scheduled_at into the past and trigger worker
    db.prepare(`UPDATE posts SET scheduled_at = ? WHERE id = ?`).run(
      new Date(Date.now() - 5000).toISOString(),
      sched.body.post.id,
    );
    const processed = await runDueScheduledPosts(db);
    expect(processed).toBe(1);

    const postsAfter = await client.get('/api/posts');
    const updated = postsAfter.body.posts.find((p: { id: string }) => p.id === sched.body.post.id);
    expect(updated.status).toBe('published');
  });

  it('publishes AI-adapted variants cleanly even when global hashtags exceed X limit', async () => {
    const client = agentA();
    await client.post('/api/auth/login').send({ email: 'ayse@marka.test', password: 'Password123' });
    const accs = await client.get('/api/accounts');
    const igAcc = accs.body.accounts.find((a: { platform: string }) => a.platform === 'instagram');
    const xAcc = accs.body.accounts.find((a: { platform: string }) => a.platform === 'x');

    const adapt = await client.post('/api/posts/adapt').send({
      topic: 'Yeni sezon keten elbise duyurusu',
      hashtags: ['Moda', 'Keten', 'Yaz', 'Sürdürülebilir', 'YeniSezon'],
      platforms: ['instagram', 'x'],
    });
    expect(adapt.status).toBe(200);

    const val = await client.post('/api/posts/validate').send({
      masterBody: adapt.body.masterBody,
      hashtags: adapt.body.hashtags,
      variants: adapt.body.variants,
      hasMedia: true,
      platforms: ['instagram', 'x'],
    });
    expect(val.body.results.every((r: { valid: boolean }) => r.valid)).toBe(true);

    const pub = await client.post('/api/posts').send({
      title: 'Keten Elbise',
      masterBody: adapt.body.masterBody,
      hashtags: adapt.body.hashtags,
      variants: adapt.body.variants,
      accountIds: [igAcc.id, xAcc.id],
      action: 'publish',
    });
    expect(pub.status).toBe(201);
    expect(pub.body.post.status).toBe('published');
  });
});
