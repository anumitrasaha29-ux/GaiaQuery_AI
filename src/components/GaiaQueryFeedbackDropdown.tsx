import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  type Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  Globe,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  MessageSquarePlus,
  Play,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  ThumbsUp,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from '../firebase.ts';
import {
  buildClientAdqlForQuestion,
  buildLocalRectificationFallback,
} from '../utils/adqlFallback.ts';
import {
  loadCachedPublicFeedback,
  loadSessionFeedback,
  loadSessionVerifiedIds,
  type LocalSessionFeedbackDoc,
  saveCachedPublicFeedback,
  saveSessionFeedback,
  saveSessionVerifiedIds,
} from '../utils/sessionState.ts';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const AUTHOR_NAME_MAX = 80;
const QUERY_CONTEXT_MAX = 400;
const COMMENT_MIN = 4;
const COMMENT_MAX = 800;
const EXPECTED_CORRECTION_MAX = 500;
const AI_RULE_MAX = 600;
const AI_ADQL_MAX = 1000;
const AI_SUMMARY_MAX = 500;

type FeedbackVisibility = 'public' | 'private';

type FirestoreFeedbackCategory =
  | 'error_report'
  | 'accuracy_correction'
  | 'feature_feedback'
  | 'general';

type FirestoreFeedbackStatus = 'open' | 'verified' | 'rectified' | 'archived';

type FirestoreFeedbackDoc = LocalSessionFeedbackDoc;

interface GaiaQueryFeedbackDropdownProps {
  sessionId: string;
  currentQuestion: string;
  currentAdql: string;
  offlineMode?: boolean;
  onExecuteAdql: (adql: string, noteQuestion?: string) => void;
  onSupervisedRulesChange?: (rules: string[]) => void;
}

const CATEGORY_OPTIONS: Array<{ id: FirestoreFeedbackCategory; label: string }> = [
  { id: 'error_report', label: 'Error Report' },
  { id: 'accuracy_correction', label: 'Accuracy Correction' },
  { id: 'feature_feedback', label: 'Feature Feedback' },
  { id: 'general', label: 'General' },
];

const CATEGORY_LABELS: Record<FirestoreFeedbackCategory, string> = {
  error_report: 'Error Report',
  accuracy_correction: 'Accuracy Correction',
  feature_feedback: 'Feature Feedback',
  general: 'General',
};

function isPermissionError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    code === 'permission-denied' ||
    msg.toLowerCase().includes('missing or insufficient permissions')
  );
}

function isOfflineOrNetworkError(error: unknown): boolean {
  if (isPermissionError(error)) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const msg = (error instanceof Error ? error.message : String(error ?? '')).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    code === 'cancelled' ||
    msg.includes('offline') ||
    msg.includes('network') ||
    msg.includes('unavailable') ||
    msg.includes('fetch')
  );
}

function timestampToMs(val: unknown): number {
  if (!val) return Date.now();
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    return (val as Timestamp).toMillis();
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : Date.now();
  }
  return Date.now();
}

function formatRelativeTime(ms: number): string {
  const diffMs = Date.now() - ms;
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return 'just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function buildValidFeedbackId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const id = `fb_${Date.now()}_${rand}`;
  return VALID_ID_REGEX.test(id) ? id : `fb_${Date.now()}`;
}

function mapSnapshotDoc(
  id: string,
  raw: Record<string, unknown>
): FirestoreFeedbackDoc {
  const vis: FeedbackVisibility =
    raw.visibility === 'public' || raw.visibility === 'private'
      ? raw.visibility
      : raw.isPublic
        ? 'public'
        : 'private';
  return {
    id,
    sessionId: String(raw.sessionId ?? ''),
    authorId: String(raw.authorId ?? ''),
    authorName: String(raw.authorName ?? 'Observer'),
    visibility: vis,
    category: (raw.category as FirestoreFeedbackCategory) ?? 'general',
    rating: typeof raw.rating === 'number' ? raw.rating : 5,
    queryContext: String(raw.queryContext ?? ''),
    comment: String(raw.comment ?? ''),
    expectedCorrection: String(raw.expectedCorrection ?? ''),
    status: (raw.status as FirestoreFeedbackStatus) ?? 'open',
    verifiedCount: typeof raw.verifiedCount === 'number' ? raw.verifiedCount : 0,
    aiRectificationRule: String(raw.aiRectificationRule ?? ''),
    aiRectifiedAdql: String(raw.aiRectifiedAdql ?? ''),
    aiSummary: String(raw.aiSummary ?? ''),
    isPublic: vis === 'public',
    createdAtMs: timestampToMs(raw.createdAt),
    updatedAtMs: timestampToMs(raw.updatedAt),
  };
}

const EMBEDDED_ADQL_REGEX =
  /\b(SELECT\s+(?:TOP\s+\d+\s+)?[\s\S]+?\bFROM\s+gaiadr3\.gaia_source\b[^;]*)/i;

function resolveRunnableAdqlForCard(item: FirestoreFeedbackDoc): {
  adql: string;
  label: 'Run Rectified ADQL' | 'Run ADQL';
  noteQuestion?: string;
} | null {
  const rectified = item.aiRectifiedAdql.trim();
  const qCtx = item.queryContext.trim();
  const expected = item.expectedCorrection.trim();
  const rule = item.aiRectificationRule.trim();

  if (rectified) {
    return {
      adql: rectified,
      label: 'Run Rectified ADQL',
      noteQuestion: qCtx && !/^\s*select\b/i.test(qCtx) ? qCtx : undefined,
    };
  }

  for (const candidate of [qCtx, expected, rule]) {
    if (!candidate) continue;
    const match = candidate.match(EMBEDDED_ADQL_REGEX);
    if (match && match[1]) {
      return {
        adql: match[1].trim(),
        label: 'Run ADQL',
        noteQuestion: qCtx && !/^\s*select\b/i.test(qCtx) ? qCtx : undefined,
      };
    }
  }

  const combinedHint = [qCtx, expected, rule].filter(Boolean).join(' ').trim();
  if (!combinedHint) {
    return null;
  }

  const plan = buildClientAdqlForQuestion(combinedHint);
  return {
    adql: plan.adql,
    label: 'Run ADQL',
    noteQuestion: qCtx || expected || rule,
  };
}

export function GaiaQueryFeedbackDropdown({
  sessionId,
  currentQuestion,
  currentAdql,
  offlineMode = false,
  onExecuteAdql,
  onSupervisedRulesChange,
}: GaiaQueryFeedbackDropdownProps) {
  const [open, setOpen] = useState(false);
  const [activeView, setActiveView] = useState<'feed' | 'submit'>('feed');
  const [feedMode, setFeedMode] = useState<FeedbackVisibility>(() =>
    offlineMode ? 'private' : 'public'
  );
  const [postVisibility, setPostVisibility] = useState<FeedbackVisibility>(() =>
    offlineMode ? 'private' : 'public'
  );

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [publicItems, setPublicItems] = useState<FirestoreFeedbackDoc[]>(() =>
    loadCachedPublicFeedback()
  );
  const [privateItems, setPrivateItems] = useState<FirestoreFeedbackDoc[]>(() =>
    loadSessionFeedback(sessionId)
  );
  const [loadingPublic, setLoadingPublic] = useState(!offlineMode);
  const [loadingPrivate, setLoadingPrivate] = useState(!offlineMode);
  const [submitting, setSubmitting] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [rectifyingId, setRectifyingId] = useState<string | null>(null);
  const [verifiedIds, setVerifiedIds] = useState<Record<string, boolean>>(() =>
    loadSessionVerifiedIds(sessionId)
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const [category, setCategory] = useState<FirestoreFeedbackCategory>('error_report');
  const [rating, setRating] = useState<number>(4);
  const [comment, setComment] = useState('');
  const [expectedCorrection, setExpectedCorrection] = useState('');
  const [attachQuery, setAttachQuery] = useState(true);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const hasVerifiedCloudAuth = Boolean(user && user.emailVerified);

  // Track Firebase Auth readiness & current signed-in Google user
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // 1. Shared real-time Public Feedback feed (visibility == 'public') visible to ALL users
  useEffect(() => {
    if (offlineMode || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      setPublicItems(loadCachedPublicFeedback());
      setLoadingPublic(false);
      return;
    }
    if (!authReady) return;
    setLoadingPublic(true);
    const collectionPath = 'gaiaquery_feedback';
    const publicQuery = query(
      collection(db, collectionPath),
      where('visibility', '==', 'public'),
      limit(40)
    );

    const unsubscribe = onSnapshot(
      publicQuery,
      (snapshot) => {
        const docs = snapshot.docs
          .map((d) => mapSnapshotDoc(d.id, d.data()))
          .filter((docItem) => docItem.visibility === 'public' && docItem.status !== 'archived')
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setPublicItems(docs);
        saveCachedPublicFeedback(docs);
        setLoadingPublic(false);
      },
      (error) => {
        setLoadingPublic(false);
        if (isOfflineOrNetworkError(error)) {
          setPublicItems(loadCachedPublicFeedback());
          return;
        }
        handleFirestoreError(error, OperationType.LIST, collectionPath);
      }
    );

    return unsubscribe;
  }, [authReady, offlineMode]);

  // 2. Author-only Private Feedback feed (visibility == 'private' in Firestore when signed in,
  // or local sessionStorage when signed out or offline)
  useEffect(() => {
    if (
      offlineMode ||
      (typeof navigator !== 'undefined' && !navigator.onLine) ||
      !authReady ||
      !user ||
      !user.emailVerified
    ) {
      setPrivateItems(
        loadSessionFeedback(sessionId).filter((d) => d.visibility !== 'public')
      );
      setVerifiedIds(loadSessionVerifiedIds(sessionId));
      setLoadingPrivate(false);
      return;
    }

    setLoadingPrivate(true);
    const collectionPath = 'gaiaquery_feedback';
    const privateQuery = query(
      collection(db, collectionPath),
      where('authorId', '==', user.uid),
      limit(80)
    );

    const unsubscribe = onSnapshot(
      privateQuery,
      (snapshot) => {
        const docs = snapshot.docs
          .map((d) => mapSnapshotDoc(d.id, d.data()))
          .filter(
            (docItem) =>
              docItem.authorId === user.uid &&
              docItem.visibility === 'private' &&
              docItem.status !== 'archived'
          )
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setPrivateItems(docs);
        setLoadingPrivate(false);
      },
      (error) => {
        setLoadingPrivate(false);
        if (isOfflineOrNetworkError(error)) {
          setPrivateItems(
            loadSessionFeedback(sessionId).filter((d) => d.visibility !== 'public')
          );
          return;
        }
        handleFirestoreError(error, OperationType.LIST, collectionPath);
      }
    );

    return unsubscribe;
  }, [authReady, user, sessionId, offlineMode]);

  // Strictly isolate supervised learning rules to the current user's active session only.
  // NEVER auto-apply other users' public feedback rules or ADQL changes.
  const activeSupervisedRules = useMemo(() => {
    const rules: string[] = [];
    const seen = new Set<string>();
    const combined = [...privateItems, ...publicItems];
    for (const item of combined) {
      if (item.sessionId !== sessionId) continue;
      if (hasVerifiedCloudAuth && user && item.authorId !== user.uid) continue;
      const rule = item.aiRectificationRule.trim();
      if (item.status === 'rectified' && rule.length >= 8 && !seen.has(rule)) {
        seen.add(rule);
        rules.push(rule);
      }
    }
    return rules;
  }, [privateItems, publicItems, sessionId, hasVerifiedCloudAuth, user]);

  useEffect(() => {
    onSupervisedRulesChange?.(activeSupervisedRules);
  }, [activeSupervisedRules, onSupervisedRulesChange]);

  // Close dropdown on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setFormError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to complete Google sign-in.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const requestAiRectification = async (payload: {
    authorName: string;
    category: FirestoreFeedbackCategory;
    comment: string;
    expectedCorrection: string;
    queryContext: string;
    relatedAdql?: string;
  }) => {
    if (offlineMode || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return buildLocalRectificationFallback(payload);
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch('/api/feedback/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Gaia-Session-Id': sessionId,
        },
        body: JSON.stringify({
          sessionId,
          ...payload,
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        return buildLocalRectificationFallback(payload);
      }
      const data = (await res.json()) as {
        diagnosis?: string;
        learnedRule?: string;
        correctedAdql?: string;
      };
      const rawRule = (data.learnedRule ?? '').trim();
      const rawSummary = (data.diagnosis ?? '').trim();
      const rawAdql = (data.correctedAdql ?? '').trim();

      return {
        aiRectificationRule: (
          rawRule.length >= 8
            ? rawRule
            : `Apply session feedback constraint: ${payload.comment.slice(0, 220)}`
        ).slice(0, AI_RULE_MAX),
        aiSummary: (
          rawSummary.length >= 8
            ? rawSummary
            : 'Analyzed feedback and updated your active session ADQL rules.'
        ).slice(0, AI_SUMMARY_MAX),
        aiRectifiedAdql: rawAdql.slice(0, AI_ADQL_MAX),
      };
    } catch {
      return buildLocalRectificationFallback(payload);
    } finally {
      window.clearTimeout(timer);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (postVisibility === 'public' && (offlineMode || (typeof navigator !== 'undefined' && !navigator.onLine))) {
      setFormError('Offline Mode active — switch to Private above to save notes locally offline.');
      return;
    }

    if (postVisibility === 'public' && (!hasVerifiedCloudAuth || !user)) {
      setFormError('Sign in with Google to publish a live public comment visible to everyone.');
      return;
    }

    const cleanComment = comment.trim().slice(0, COMMENT_MAX);
    if (cleanComment.length < COMMENT_MIN) {
      setFormError(`Please enter at least ${COMMENT_MIN} characters of feedback.`);
      return;
    }

    const cleanAuthorName = (
      hasVerifiedCloudAuth && user?.displayName?.trim()
        ? user.displayName.trim()
        : 'Private Observer'
    ).slice(0, AUTHOR_NAME_MAX);
    const cleanExpected = expectedCorrection.trim().slice(0, EXPECTED_CORRECTION_MAX);
    const cleanQueryContext = attachQuery
      ? (currentQuestion.trim() || currentAdql.trim()).slice(0, QUERY_CONTEXT_MAX)
      : '';
    const clampedRating = Math.max(1, Math.min(5, Math.round(rating)));

    setSubmitting(true);
    setFormError(null);
    setFormSuccess(null);

    const feedbackId = buildValidFeedbackId();

    // Private local-session fallback when not signed into Google or operating offline
    if (postVisibility === 'private' && (offlineMode || !hasVerifiedCloudAuth || !user)) {
      const nowMs = Date.now();
      const baseDoc: FirestoreFeedbackDoc = {
        id: feedbackId,
        sessionId,
        authorId: sessionId,
        authorName: cleanAuthorName,
        visibility: 'private',
        category,
        rating: clampedRating,
        queryContext: cleanQueryContext,
        comment: cleanComment,
        expectedCorrection: cleanExpected,
        status: 'open',
        verifiedCount: 0,
        aiRectificationRule: '',
        aiRectifiedAdql: '',
        aiSummary: '',
        isPublic: false,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };

      setPrivateItems((prev) => {
        const next = [baseDoc, ...prev];
        saveSessionFeedback(sessionId, next);
        return next;
      });

      try {
        const rect = await requestAiRectification({
          authorName: cleanAuthorName,
          category,
          comment: cleanComment,
          expectedCorrection: cleanExpected,
          queryContext: cleanQueryContext,
          relatedAdql: attachQuery ? currentAdql : undefined,
        });

        setPrivateItems((prev) => {
          const next = prev.map((it) =>
            it.id === feedbackId
              ? {
                  ...it,
                  status: 'rectified' as const,
                  aiRectificationRule: rect.aiRectificationRule,
                  aiRectifiedAdql: rect.aiRectifiedAdql,
                  aiSummary: rect.aiSummary,
                  updatedAtMs: Date.now(),
                }
              : it
          );
          saveSessionFeedback(sessionId, next);
          return next;
        });

        setComment('');
        setExpectedCorrection('');
        setFeedMode('private');
        setFormSuccess('Saved privately in your local session & rectified for your interface.');
        setActiveView('feed');
      } catch {
        setComment('');
        setExpectedCorrection('');
        setFeedMode('private');
        setActiveView('feed');
        setFormSuccess('Saved privately in your session. Click "Rectify with AI" to retry.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!user) {
      setSubmitting(false);
      return;
    }

    const docPath = `gaiaquery_feedback/${feedbackId}`;
    const docRef = doc(db, 'gaiaquery_feedback', feedbackId);
    const isPublicPost = postVisibility === 'public';

    try {
      // Step 1: Create Firestore record conforming strictly to firebase-blueprint.json
      await setDoc(docRef, {
        sessionId,
        authorId: user.uid,
        authorName: cleanAuthorName,
        visibility: postVisibility,
        category,
        rating: clampedRating,
        queryContext: cleanQueryContext,
        comment: cleanComment,
        expectedCorrection: cleanExpected,
        status: 'open',
        verifiedCount: 0,
        aiRectificationRule: '',
        aiRectifiedAdql: '',
        aiSummary: '',
        isPublic: isPublicPost,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      setSubmitting(false);
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }

    // Step 2: Run Gemini supervised learning rectification & update feedback doc
    try {
      const rect = await requestAiRectification({
        authorName: cleanAuthorName,
        category,
        comment: cleanComment,
        expectedCorrection: cleanExpected,
        queryContext: cleanQueryContext,
        relatedAdql: attachQuery ? currentAdql : undefined,
      });

      await updateDoc(docRef, {
        status: 'rectified',
        aiRectificationRule: rect.aiRectificationRule,
        aiRectifiedAdql: rect.aiRectifiedAdql,
        aiSummary: rect.aiSummary,
        updatedAt: serverTimestamp(),
      });

      setComment('');
      setExpectedCorrection('');
      setFeedMode(postVisibility);
      setFormSuccess(
        isPublicPost
          ? 'Published live to the shared Public feed.'
          : 'Saved privately to your account (visible only to you).'
      );
      setActiveView('feed');
    } catch (error) {
      setComment('');
      setExpectedCorrection('');
      setFeedMode(postVisibility);
      setActiveView('feed');
      if (error instanceof Error && error.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(error, OperationType.UPDATE, docPath);
      }
      setFormSuccess(
        isPublicPost
          ? 'Published live to Public feed. Click "Rectify with AI" to retry analysis.'
          : 'Saved privately. Click "Rectify with AI" to retry analysis.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify = async (item: FirestoreFeedbackDoc) => {
    if (verifiedIds[item.id] || verifyingId === item.id) return;

    // Local private session item (not backed by Firestore or offline)
    if (item.visibility === 'private' && (offlineMode || !hasVerifiedCloudAuth || !user)) {
      setPrivateItems((prev) => {
        const next = prev.map((it) =>
          it.id === item.id
            ? {
                ...it,
                verifiedCount: it.verifiedCount + 1,
                status: it.status === 'open' ? ('verified' as const) : it.status,
                updatedAtMs: Date.now(),
              }
            : it
        );
        saveSessionFeedback(sessionId, next);
        return next;
      });
      setVerifiedIds((prev) => {
        const next = { ...prev, [item.id]: true };
        saveSessionVerifiedIds(sessionId, next);
        return next;
      });
      return;
    }

    if (!hasVerifiedCloudAuth || !user) {
      setFormError('Sign in with Google to verify public comments.');
      return;
    }
    if (!VALID_ID_REGEX.test(item.id) || !VALID_ID_REGEX.test(user.uid)) return;

    setVerifyingId(item.id);
    setFormError(null);

    const verificationPath = `gaiaquery_feedback/${item.id}/verifications/${user.uid}`;
    const verificationRef = doc(db, 'gaiaquery_feedback', item.id, 'verifications', user.uid);
    const parentRef = doc(db, 'gaiaquery_feedback', item.id);

    try {
      const existingReceipt = await getDoc(verificationRef);
      if (existingReceipt.exists()) {
        setVerifiedIds((prev) => ({ ...prev, [item.id]: true }));
        setVerifyingId(null);
        return;
      }

      const verifierName = (user.displayName?.trim() || 'Verified Observer').slice(
        0,
        AUTHOR_NAME_MAX
      );
      const nextStatus: FirestoreFeedbackStatus =
        item.status === 'open' ? 'verified' : item.status;

      const batch = writeBatch(db);
      batch.set(verificationRef, {
        feedbackId: item.id,
        verifierId: user.uid,
        verifierName,
        isPublic: item.visibility === 'public',
        createdAt: serverTimestamp(),
      });
      batch.update(parentRef, {
        verifiedCount: increment(1),
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      setVerifiedIds((prev) => ({ ...prev, [item.id]: true }));
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, verificationPath);
    } finally {
      setVerifyingId(null);
    }
  };

  const handleRectify = async (item: FirestoreFeedbackDoc) => {
    // Only the author can rectify Firestore-hosted items
    if (item.visibility === 'private' && (offlineMode || !hasVerifiedCloudAuth || !user)) {
      if (item.sessionId !== sessionId) return;
      setRectifyingId(item.id);
      setFormError(null);
      try {
        const rect = await requestAiRectification({
          authorName: item.authorName,
          category: item.category,
          comment: item.comment,
          expectedCorrection: item.expectedCorrection,
          queryContext: item.queryContext,
        });
        setPrivateItems((prev) => {
          const next = prev.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  status: 'rectified' as const,
                  aiRectificationRule: rect.aiRectificationRule,
                  aiRectifiedAdql: rect.aiRectifiedAdql,
                  aiSummary: rect.aiSummary,
                  updatedAtMs: Date.now(),
                }
              : it
          );
          saveSessionFeedback(sessionId, next);
          return next;
        });
      } catch (error) {
        setFormError(error instanceof Error ? error.message : 'Unable to rectify entry.');
      } finally {
        setRectifyingId(null);
      }
      return;
    }

    if (!hasVerifiedCloudAuth || !user || item.authorId !== user.uid) {
      setFormError('Only the author can re-rectify this comment.');
      return;
    }

    setRectifyingId(item.id);
    setFormError(null);
    const docPath = `gaiaquery_feedback/${item.id}`;
    const docRef = doc(db, 'gaiaquery_feedback', item.id);

    try {
      const rect = await requestAiRectification({
        authorName: item.authorName,
        category: item.category,
        comment: item.comment,
        expectedCorrection: item.expectedCorrection,
        queryContext: item.queryContext,
      });

      await updateDoc(docRef, {
        status: 'rectified',
        aiRectificationRule: rect.aiRectificationRule,
        aiRectifiedAdql: rect.aiRectifiedAdql,
        aiSummary: rect.aiSummary,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(error, OperationType.UPDATE, docPath);
      }
      setFormError(error instanceof Error ? error.message : 'Unable to rectify entry.');
    } finally {
      setRectifyingId(null);
    }
  };

  const displayedItems = feedMode === 'public' ? publicItems : privateItems;
  const loadingCurrentFeed = feedMode === 'public' ? loadingPublic : loadingPrivate;
  const totalCount = publicItems.length + privateItems.length;

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="GaiaQuery Public & Private Feedback"
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
          open
            ? 'border-emerald-400/75 bg-emerald-500/18 text-[#FFF4E0]'
            : 'border-slate-800 bg-[#04060D] text-slate-200 hover:border-emerald-400/55 hover:text-[#FFF4E0]'
        }`}
      >
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
        <span>GaiaQuery</span>
        <span className="font-mono text-[10px] tabular-nums text-emerald-300">
          ({totalCount})
        </span>
        <ChevronDown
          className={`h-3 w-3 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="GaiaQuery Public and Private Feedback"
          className="absolute right-0 top-10 z-50 flex max-h-[min(600px,84dvh)] w-[min(445px,94vw)] flex-col overflow-hidden rounded-xl border border-slate-700/90 bg-[#080B16] text-xs text-[#FFF4E0] shadow-2xl"
        >
          {/* Dropdown Header */}
          <div className="flex items-start justify-between gap-2 border-b border-slate-800 px-3.5 py-2.5">
            <div>
              <div className="flex items-center gap-1.5">
                <BrainCircuit className="h-4 w-4 text-emerald-400" />
                <span className="font-display text-sm font-semibold text-[#FFF4E0]">
                  GaiaQuery Feedback
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Public shared live · Private author-only ·{' '}
                <span className="font-mono tabular-nums text-emerald-300">
                  {activeSupervisedRules.length} local rules
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close GaiaQuery feedback"
              className="rounded p-1 text-slate-400 hover:text-[#FFF4E0]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Auth + Primary View Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#060913] px-3 py-1.5">
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#04060D] p-0.5">
              <button
                type="button"
                onClick={() => setActiveView('feed')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  activeView === 'feed'
                    ? 'bg-emerald-500/20 text-[#FFF4E0]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Session Feed ({totalCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setFormSuccess(null);
                  setActiveView('submit');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  activeView === 'submit'
                    ? 'bg-sky-500/20 text-[#FFF4E0]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <MessageSquarePlus className="h-3 w-3" />
                <span>Post / Rectify</span>
              </button>
            </div>

            {user ? (
              <div className="flex items-center gap-1.5">
                <span className="max-w-[115px] truncate text-[10px] text-emerald-300">
                  {user.displayName || 'Observer'}
                </span>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  title="Sign out"
                  className="inline-flex items-center gap-1 rounded border border-slate-800 bg-[#04060D] px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-slate-600 hover:text-[#FFF4E0]"
                >
                  <LogOut className="h-2.5 w-2.5" />
                  <span>Out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleSignIn()}
                className="inline-flex items-center gap-1 rounded-md border border-sky-400/60 bg-sky-500/15 px-2 py-1 text-[10px] font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
              >
                {signingIn ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <LogIn className="h-3 w-3" />
                )}
                <span>Sign in with Google</span>
              </button>
            )}
          </div>

          {/* Public / Private Sub-Mode Switcher inside Feed */}
          {activeView === 'feed' && (
            <div className="flex items-center justify-between gap-2 border-b border-slate-800/70 bg-[#050811] px-3 py-1.5">
              <div className="grid w-full grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-[#04060D] p-0.5">
                <button
                  type="button"
                  onClick={() => setFeedMode('public')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    feedMode === 'public'
                      ? 'bg-sky-500/20 text-sky-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Globe className="h-3 w-3 text-sky-300" />
                  <span>Public ({publicItems.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFeedMode('private')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    feedMode === 'private'
                      ? 'bg-amber-500/20 text-amber-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Lock className="h-3 w-3 text-amber-300" />
                  <span>Private ({privateItems.length})</span>
                </button>
              </div>
            </div>
          )}

          {formError && (
            <div className="flex items-center justify-between gap-2 border-b border-orange-500/35 bg-orange-500/10 px-3.5 py-1.5 text-[11px] text-orange-200">
              <span>{formError}</span>
              <button
                type="button"
                onClick={() => setFormError(null)}
                className="text-orange-300 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          {formSuccess && activeView === 'feed' && (
            <div className="flex items-center justify-between gap-2 border-b border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-[11px] text-emerald-200">
              <span>{formSuccess}</span>
              <button
                type="button"
                onClick={() => setFormSuccess(null)}
                className="text-emerald-300 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* Submit Form View */}
          {activeView === 'submit' ? (
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-2.5 overflow-y-auto p-3.5"
            >
              {/* Visibility Toggle (Public vs Private, YouTube-style) */}
              <div className="space-y-1">
                <span className="text-[10px] text-slate-400">Comment Visibility</span>
                <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-800 bg-[#04060D] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPostVisibility('public');
                      setFormError(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                      postVisibility === 'public'
                        ? 'bg-sky-500/20 text-[#FFF4E0] border border-sky-400/50'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5 text-sky-300" />
                    <span>Public</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPostVisibility('private');
                      setFormError(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                      postVisibility === 'private'
                        ? 'bg-amber-500/20 text-[#FFF4E0] border border-amber-400/50'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    <Lock className="h-3.5 w-3.5 text-amber-300" />
                    <span>Private</span>
                  </button>
                </div>
                <p className="text-[10px] text-slate-400">
                  {postVisibility === 'public'
                    ? 'Public: Visible to all users in the shared live feed.'
                    : 'Private: Readable and writable only by you.'}
                </p>
              </div>

              {postVisibility === 'public' && !hasVerifiedCloudAuth ? (
                <div className="flex flex-col items-center justify-center gap-2.5 rounded-lg border border-slate-800 bg-[#050812] p-4 text-center">
                  <Globe className="h-6 w-6 text-sky-300" />
                  <p className="text-[11px] leading-relaxed text-slate-300">
                    Sign in with Google to publish a verified comment to the shared Public feed, or
                    switch to <span className="text-amber-300 font-medium">Private</span> above to
                    save a note for your own session immediately.
                  </p>
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={() => void handleSignIn()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                  >
                    {signingIn ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <LogIn className="h-3.5 w-3.5" />
                    )}
                    <span>Sign in with Google</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-400">Category</span>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value as FirestoreFeedbackCategory)}
                        className="w-full rounded-lg border border-slate-800 bg-[#04060D] px-2 py-1.5 text-xs text-[#FFF4E0] focus:border-sky-400 focus:outline-none"
                      >
                        {CATEGORY_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="space-y-1">
                      <span className="text-[10px] text-slate-400">Accuracy Rating</span>
                      <div className="flex h-[30px] items-center gap-1 rounded-lg border border-slate-800 bg-[#04060D] px-2">
                        {[1, 2, 3, 4, 5].map((starVal) => (
                          <button
                            key={starVal}
                            type="button"
                            onClick={() => setRating(starVal)}
                            aria-label={`Rate ${starVal} out of 5`}
                            className="p-0.5"
                          >
                            <Star
                              className={`h-3.5 w-3.5 ${
                                starVal <= rating
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-600'
                              }`}
                            />
                          </button>
                        ))}
                        <span className="ml-auto font-mono text-[10px] tabular-nums text-slate-400">
                          {rating}/5
                        </span>
                      </div>
                    </div>
                  </div>

                  <label className="block space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>
                        {postVisibility === 'public'
                          ? 'Public Comment or Observed Error'
                          : 'Private Note or Local Query Correction'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {comment.length}/{COMMENT_MAX}
                      </span>
                    </div>
                    <textarea
                      value={comment}
                      onChange={(e) => setComment(e.target.value.slice(0, COMMENT_MAX))}
                      rows={3}
                      required
                      minLength={COMMENT_MIN}
                      maxLength={COMMENT_MAX}
                      placeholder="Share an ADQL edge case, star classification note, 3D orbital observation, or rating..."
                      className="w-full resize-none rounded-lg border border-slate-800 bg-[#04060D] p-2.5 text-xs text-[#FFF4E0] placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>Expected Correction (optional, guides your session AI)</span>
                      <span className="font-mono tabular-nums">
                        {expectedCorrection.length}/{EXPECTED_CORRECTION_MAX}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={expectedCorrection}
                      onChange={(e) =>
                        setExpectedCorrection(e.target.value.slice(0, EXPECTED_CORRECTION_MAX))
                      }
                      maxLength={EXPECTED_CORRECTION_MAX}
                      placeholder="e.g., Enforce parallax > 0 AND parallax_over_error > 5 for LOG10(parallax)"
                      className="w-full rounded-lg border border-slate-800 bg-[#04060D] px-2.5 py-1.5 text-xs text-[#FFF4E0] placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                    />
                  </label>

                  {currentQuestion && (
                    <label className="flex items-start gap-2 rounded-lg border border-slate-800/80 bg-[#04060D] p-2 text-[11px] text-slate-300">
                      <input
                        type="checkbox"
                        checked={attachQuery}
                        onChange={(e) => setAttachQuery(e.target.checked)}
                        className="mt-0.5 accent-sky-400"
                      />
                      <span className="min-w-0 leading-snug">
                        Attach active query context:{' '}
                        <span className="text-sky-300">
                          &ldquo;{currentQuestion.slice(0, 75)}&rdquo;
                        </span>
                      </span>
                    </label>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className={`flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-slate-950 transition-colors disabled:opacity-50 ${
                      postVisibility === 'public'
                        ? 'bg-sky-500 hover:bg-sky-400'
                        : 'bg-amber-400 hover:bg-amber-300'
                    }`}
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>
                          {postVisibility === 'public'
                            ? 'Publishing Publicly & Rectifying…'
                            : 'Saving Privately & Rectifying…'}
                        </span>
                      </>
                    ) : (
                      <>
                        <Send className="h-3.5 w-3.5" />
                        <span>
                          {postVisibility === 'public'
                            ? 'Publish Public Comment'
                            : 'Save Private Comment'}
                        </span>
                      </>
                    )}
                  </button>
                </>
              )}
            </form>
          ) : (
            /* Live Public / Author-Only Private Feed */
            <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
              {loadingCurrentFeed ? (
                <div className="flex items-center justify-center gap-2 py-8 text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin text-sky-300" />
                  <span>
                    {feedMode === 'public'
                      ? 'Syncing live public comments…'
                      : 'Loading your private comments…'}
                  </span>
                </div>
              ) : displayedItems.length === 0 ? (
                <div className="space-y-2 py-8 text-center">
                  <p className="text-xs text-slate-300">
                    {feedMode === 'public'
                      ? 'No public comments yet.'
                      : 'No private comments yet.'}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {feedMode === 'public'
                      ? 'Click "Post / Rectify" to share a live public comment visible to everyone.'
                      : 'Click "Post / Rectify" and select Private to keep personal notes visible only to you.'}
                  </p>
                </div>
              ) : (
                displayedItems.map((item) => {
                  const isVerifiedByMe = Boolean(verifiedIds[item.id]);
                  const isVerifying = verifyingId === item.id;
                  const isRectifying = rectifyingId === item.id;
                  const isOwnItem = Boolean(
                    (hasVerifiedCloudAuth && user && item.authorId === user.uid) ||
                      (!hasVerifiedCloudAuth && item.sessionId === sessionId)
                  );
                  const isActiveLocalRule =
                    item.sessionId === sessionId &&
                    isOwnItem &&
                    item.status === 'rectified' &&
                    item.aiRectificationRule.trim().length >= 8;

                  return (
                    <article
                      key={item.id}
                      className="space-y-2 rounded-lg border border-slate-800/90 bg-[#050812] p-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {item.visibility === 'public' ? (
                              <Globe className="h-3 w-3 shrink-0 text-sky-300" />
                            ) : (
                              <Lock className="h-3 w-3 shrink-0 text-amber-300" />
                            )}
                            <span className="truncate font-semibold text-[#FFF4E0]">
                              {item.authorName}
                            </span>
                            <span className="text-slate-600">·</span>
                            <span className="font-mono text-[10px] text-sky-300">
                              {CATEGORY_LABELS[item.category] ?? item.category}
                            </span>
                            <span className="text-slate-600">·</span>
                            <span className="font-mono text-[10px] tabular-nums text-amber-300">
                              ★ {item.rating}/5
                            </span>
                            <span className="text-slate-600">·</span>
                            <span className="font-mono text-[10px] text-slate-500">
                              {formatRelativeTime(item.createdAtMs)}
                            </span>
                          </div>
                        </div>

                        <span
                          className={`shrink-0 font-mono text-[10px] ${
                            item.status === 'rectified'
                              ? 'text-emerald-400'
                              : item.status === 'verified'
                                ? 'text-sky-300'
                                : 'text-amber-300'
                          }`}
                        >
                          {item.status === 'rectified'
                            ? '✓ AI Rectified'
                            : item.status === 'verified'
                              ? '✓ Verified'
                              : '● Open'}
                        </span>
                      </div>

                      <p className="text-[11px] leading-relaxed text-slate-200">{item.comment}</p>

                      {item.queryContext && (
                        <div className="truncate rounded border border-slate-800/80 bg-[#04060D] px-2 py-1 text-[10px] text-slate-400">
                          <span className="font-medium text-sky-300">Query:</span>{' '}
                          <span className="font-mono text-slate-300">{item.queryContext}</span>
                        </div>
                      )}

                      {item.expectedCorrection && (
                        <div className="text-[10px] text-slate-400">
                          <span className="font-medium text-slate-300">Suggested fix:</span>{' '}
                          {item.expectedCorrection}
                        </div>
                      )}

                      {item.aiRectificationRule && (
                        <div className="space-y-1 rounded-md border border-emerald-500/30 bg-emerald-950/25 p-2">
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
                              <Sparkles className="h-3 w-3" />
                              <span>AI Suggestion</span>
                            </span>
                            <span className="font-mono text-[9px] text-emerald-400">
                              {isActiveLocalRule ? 'Active in Your Session' : 'Local-Only Preview'}
                            </span>
                          </div>
                          {item.aiSummary && (
                            <p className="text-[10px] leading-snug text-slate-300">
                              {item.aiSummary}
                            </p>
                          )}
                          <p className="font-mono text-[10px] leading-snug text-emerald-200/95">
                            Rule: {item.aiRectificationRule}
                          </p>
                        </div>
                      )}

                      {(() => {
                        const runnable = resolveRunnableAdqlForCard(item);
                        if (!runnable) return null;
                        return (
                          <div className="pt-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                onExecuteAdql(runnable.adql, runnable.noteQuestion);
                                setOpen(false);
                              }}
                              title="Copy and execute this ADQL strictly inside your own local session"
                              className="inline-flex items-center gap-1 rounded border border-sky-400/50 bg-sky-500/15 px-2.5 py-1 text-[10px] font-medium text-sky-200 transition-colors hover:bg-sky-500/25"
                            >
                              <Play className="h-2.5 w-2.5 fill-current" />
                              <span>{runnable.label}</span>
                            </button>
                          </div>
                        );
                      })()}

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => void handleVerify(item)}
                          disabled={isVerifiedByMe || isVerifying}
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] tabular-nums transition-colors ${
                            isVerifiedByMe
                              ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                              : 'border-slate-800 bg-[#080B16] text-slate-300 hover:border-emerald-400/60 hover:text-[#FFF4E0]'
                          }`}
                        >
                          {isVerifying ? (
                            <Loader2 className="h-2.5 w-2.5 animate-spin text-emerald-300" />
                          ) : isVerifiedByMe ? (
                            <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <ThumbsUp className="h-2.5 w-2.5 text-sky-300" />
                          )}
                          <span>
                            {isVerifiedByMe ? 'Verified' : 'Verify'} ({item.verifiedCount})
                          </span>
                        </button>

                        {isOwnItem && (
                          <button
                            type="button"
                            onClick={() => void handleRectify(item)}
                            disabled={isRectifying}
                            className="inline-flex items-center gap-1 rounded border border-slate-800 bg-[#080B16] px-2 py-0.5 text-[10px] text-slate-300 hover:border-sky-400/60 hover:text-[#FFF4E0] disabled:opacity-50"
                          >
                            {isRectifying ? (
                              <Loader2 className="h-2.5 w-2.5 animate-spin text-sky-300" />
                            ) : (
                              <BrainCircuit className="h-2.5 w-2.5 text-emerald-400" />
                            )}
                            <span>
                              {item.aiRectificationRule ? 'Re-Rectify AI' : 'Rectify with AI'}
                            </span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
