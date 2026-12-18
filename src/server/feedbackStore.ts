import crypto from 'node:crypto';
import type {
  FeedbackCategory,
  FeedbackRectification,
  GaiaFeedbackItem,
} from '../types.ts';

export interface FeedbackSnapshot {
  sessionId: string;
  items: GaiaFeedbackItem[];
  activeRuleCount: number;
}

type StreamListener = (snapshot: FeedbackSnapshot) => void;

const VALID_SESSION_ID = /^[a-zA-Z0-9_-]{1,128}$/;

// Strictly partitioned by sessionId in volatile server memory so one user's
// feedback or ADQL rules are never surfaced or applied to another session.
const sessionStores = new Map<string, GaiaFeedbackItem[]>();
const sessionListeners = new Map<string, Set<StreamListener>>();

function normalizeSessionId(sessionId: unknown): string | null {
  if (typeof sessionId !== 'string') return null;
  const trimmed = sessionId.trim();
  return VALID_SESSION_ID.test(trimmed) ? trimmed : null;
}

function getSessionItems(sessionId: string): GaiaFeedbackItem[] {
  const validId = normalizeSessionId(sessionId);
  if (!validId) return [];
  let list = sessionStores.get(validId);
  if (!list) {
    list = [];
    sessionStores.set(validId, list);
  }
  return list;
}

export function getActiveSupervisedRules(sessionId?: string): string[] {
  const validId = normalizeSessionId(sessionId);
  if (!validId) return [];
  const items = getSessionItems(validId);
  const seen = new Set<string>();
  const rules: string[] = [];
  for (const item of items) {
    if (item.sessionId !== validId) continue;
    const rule = item.rectification?.learnedRule?.trim();
    if (rule && item.rectification?.appliedToModel && !seen.has(rule)) {
      seen.add(rule);
      rules.push(rule);
    }
  }
  return rules.slice(0, 20);
}

export function listFeedback(sessionId: string): GaiaFeedbackItem[] {
  const validId = normalizeSessionId(sessionId);
  if (!validId) return [];
  return [...getSessionItems(validId)]
    .filter((item) => item.sessionId === validId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function getFeedbackSnapshot(sessionId: string): FeedbackSnapshot {
  const validId = normalizeSessionId(sessionId);
  if (!validId) {
    return { sessionId: '', items: [], activeRuleCount: 0 };
  }
  return {
    sessionId: validId,
    items: listFeedback(validId),
    activeRuleCount: getActiveSupervisedRules(validId).length,
  };
}

export function getFeedbackById(id: string, sessionId: string): GaiaFeedbackItem | undefined {
  const validId = normalizeSessionId(sessionId);
  if (!validId) return undefined;
  return getSessionItems(validId).find(
    (item) => item.id === id && item.sessionId === validId
  );
}

export function broadcastFeedbackUpdate(sessionId: string): void {
  const validId = normalizeSessionId(sessionId);
  if (!validId) return;
  const listeners = sessionListeners.get(validId);
  if (!listeners || listeners.size === 0) return;
  const snapshot = getFeedbackSnapshot(validId);
  for (const listener of listeners) {
    try {
      listener(snapshot);
    } catch {
      listeners.delete(listener);
    }
  }
}

export function subscribeFeedbackStream(
  sessionId: string,
  listener: StreamListener
): () => void {
  const validId = normalizeSessionId(sessionId);
  if (!validId) return () => {};
  let listeners = sessionListeners.get(validId);
  if (!listeners) {
    listeners = new Set<StreamListener>();
    sessionListeners.set(validId, listeners);
  }
  listeners.add(listener);
  return () => {
    const current = sessionListeners.get(validId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      sessionListeners.delete(validId);
    }
  };
}

export function addFeedback(input: {
  sessionId: string;
  authorName?: string;
  category: FeedbackCategory;
  message: string;
  suggestedCorrection?: string;
  relatedQuestion?: string;
  relatedAdql?: string;
}): GaiaFeedbackItem {
  const validId = normalizeSessionId(input.sessionId);
  if (!validId) {
    throw new Error('A valid sessionId is required to store session feedback.');
  }

  const items = getSessionItems(validId);
  const cleanAuthor = (input.authorName ?? '').trim().slice(0, 60) || 'Session Observer';
  const cleanMessage = input.message.trim().slice(0, 1200);
  const cleanSuggestion = input.suggestedCorrection?.trim().slice(0, 800) || undefined;
  const cleanQuestion = input.relatedQuestion?.trim().slice(0, 400) || undefined;
  const cleanAdql = input.relatedAdql?.trim().slice(0, 2000) || undefined;

  const entry: GaiaFeedbackItem = {
    id: `fb-${crypto.randomUUID().slice(0, 12)}`,
    sessionId: validId,
    authorName: cleanAuthor,
    category: input.category,
    message: cleanMessage,
    suggestedCorrection: cleanSuggestion,
    relatedQuestion: cleanQuestion,
    relatedAdql: cleanAdql,
    status: 'open',
    verifications: 1,
    createdAt: new Date().toISOString(),
  };

  items.unshift(entry);
  if (items.length > 60) {
    items.length = 60;
  }
  broadcastFeedbackUpdate(validId);
  return entry;
}

export function verifyFeedback(id: string, sessionId: string): GaiaFeedbackItem | null {
  const validId = normalizeSessionId(sessionId);
  if (!validId) return null;
  const items = getSessionItems(validId);
  const target = items.find((item) => item.id === id && item.sessionId === validId);
  if (!target) return null;

  target.verifications += 1;
  if (target.status === 'open') {
    target.status = 'verified';
  }
  if (target.rectification) {
    target.rectification.appliedToModel = true;
  }
  broadcastFeedbackUpdate(validId);
  return target;
}

export function applyRectification(
  id: string,
  sessionId: string,
  rectification: FeedbackRectification
): GaiaFeedbackItem | null {
  const validId = normalizeSessionId(sessionId);
  if (!validId) return null;
  const items = getSessionItems(validId);
  const target = items.find((item) => item.id === id && item.sessionId === validId);
  if (!target) return null;

  target.rectification = rectification;
  target.status = 'rectified';
  broadcastFeedbackUpdate(validId);
  return target;
}
