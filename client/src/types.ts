export type PageId =
  | 'overview'
  | 'composer'
  | 'studio'
  | 'chat'
  | 'accounts'
  | 'knowledge'
  | 'calendar'
  | 'settings';

export type PlatformId =
  | 'instagram'
  | 'tiktok'
  | 'youtube'
  | 'x'
  | 'linkedin'
  | 'facebook'
  | 'threads'
  | 'pinterest';

export interface PlatformSpec {
  id: PlatformId;
  name: string;
  shortName: string;
  maxChars: number;
  recommendedChars: number;
  maxHashtags: number;
  recommendedHashtags: number;
  requiresMedia: boolean;
  requiresTitle: boolean;
  preferredRatios: string[];
  toneGuide: string;
  accentColor: string;
  ctaHint: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
  isDemo: boolean;
  sessionId: string;
}

export interface SessionItem {
  id: string;
  label: string;
  ipAddress: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  current: boolean;
}

export interface SocialAccount {
  id: string;
  platform: PlatformId;
  accountName: string;
  handle: string;
  followersCount: number;
  connectionMode: 'sandbox' | 'webhook';
  webhookUrl: string;
  hasToken: boolean;
  tokenPreview: string;
  status: 'active' | 'paused' | 'expired';
  defaultTone: string;
  defaultHashtags: string[];
  lastCheckedAt: string | null;
  createdAt: string;
}

export interface MediaAsset {
  id: string;
  title: string;
  url: string;
  source: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  aspectRatio: string | null;
  sizeBytes: number;
  createdAt: string;
}

export interface PostTarget {
  id: string;
  accountId: string;
  accountName: string;
  handle: string;
  platform: PlatformId;
  connectionMode: string;
  adaptedTitle: string;
  adaptedBody: string;
  status: 'pending' | 'published' | 'failed';
  remotePostId: string | null;
  remoteUrl: string | null;
  errorMessage: string | null;
  metrics: {
    simulated?: boolean;
    impressions?: number;
    likes?: number;
    comments?: number;
    shares?: number;
    saves?: number;
  };
  publishedAt: string | null;
  attempts: number;
}

export interface PostItem {
  id: string;
  title: string;
  masterBody: string;
  hashtags: string[];
  mediaId: string | null;
  mediaUrl: string | null;
  mediaRatio: string | null;
  variants: Record<string, { title?: string; body: string }>;
  status: 'draft' | 'scheduled' | 'published' | 'partial' | 'failed';
  scheduledAt: string | null;
  publishedAt: string | null;
  campaignTag: string;
  createdAt: string;
  updatedAt: string;
  targets: PostTarget[];
}

export interface ValidationIssue {
  level: 'error' | 'warning';
  code: string;
  message: string;
}

export interface PlatformValidation {
  platform: PlatformId;
  valid: boolean;
  charCount: number;
  maxChars: number;
  hashtagCount: number;
  maxHashtags: number;
  score: number;
  issues: ValidationIssue[];
}

export interface RagCitation {
  docId: string;
  docTitle: string;
  chunkId: string;
  chunkIndex: number;
  snippet: string;
  score: number;
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  filename: string;
  mimeType: string;
  charCount: number;
  chunkCount: number;
  category: string;
  createdAt: string;
}

export interface ConversationItem {
  id: string;
  title: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  provider: string;
  model: string;
  citations: RagCitation[];
  createdAt: string;
}

export interface BrandKit {
  brandName: string;
  tagline: string;
  handle: string;
  voiceTone: string;
  targetAudience: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  defaultHashtags: string[];
}

export interface AiSettings {
  provider: 'local' | 'gemini' | 'openai';
  model: string;
  baseUrl: string;
  hasApiKey: boolean;
  apiKeyPreview: string;
  temperature: number;
  systemPrompt: string;
}

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  dueAt: string | null;
  priority: 'low' | 'medium' | 'high';
  status: 'todo' | 'in_progress' | 'done';
  linkedPlatform: string;
  reminderEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  tags: string[];
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OverviewPayload {
  summary: {
    totalAccounts: number;
    activeAccounts: number;
    totalFollowers: number;
    totalPosts: number;
    publishedPosts: number;
    scheduledPosts: number;
    draftPosts: number;
    attentionPosts: number;
    pendingTasks: number;
    overdueTasks: number;
    knowledgeDocs: number;
    knowledgeChunks: number;
    mediaAssets: number;
    simulatedImpressions: number;
    simulatedEngagements: number;
    engagementRate: number;
    liveWebhookCount: number;
  };
  platformStats: Record<string, { targets: number; published: number; failed: number; impressions: number }>;
  upcomingPosts: Array<{ id: string; title: string; scheduledAt: string | null; campaignTag: string }>;
  upcomingTasks: Array<{ id: string; title: string; dueAt: string | null; priority: string; status: string; linkedPlatform: string }>;
  recentLogs: Array<{ id: string; action: string; entityType: string; details: string; createdAt: string }>;
}

export interface ComposerSeed {
  title?: string;
  body?: string;
  hashtags?: string[];
  media?: MediaAsset;
}

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'error';
  text: string;
}
