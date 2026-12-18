import 'dotenv/config';
import express, { type Request } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  addFeedback,
  applyRectification,
  getFeedbackById,
  getFeedbackSnapshot,
  subscribeFeedbackStream,
  verifyFeedback,
} from './src/server/feedbackStore.ts';
import {
  AdqlValidationError,
  analyzeFeedbackAndRectify,
  checkEsaTapAvailability,
  runGaiaQueryPipeline,
} from './src/server/gaiaService.ts';
import type { FeedbackCategory } from './src/types.ts';

const VALID_FEEDBACK_CATEGORIES = new Set<FeedbackCategory>([
  'adql_error',
  'star_data',
  'physics_3d',
  'satellite_info',
  'general',
]);

const VALID_SESSION_ID = /^[a-zA-Z0-9_-]{1,128}$/;

function extractSessionId(req: Request): string | null {
  const fromHeader = req.headers['x-gaia-session-id'];
  const fromQuery = typeof req.query?.sessionId === 'string' ? req.query.sessionId : undefined;
  const fromBody =
    req.body && typeof req.body === 'object' && typeof (req.body as { sessionId?: unknown }).sessionId === 'string'
      ? (req.body as { sessionId: string }).sessionId
      : undefined;
  const candidate = (
    typeof fromHeader === 'string' ? fromHeader : fromBody ?? fromQuery ?? ''
  ).trim();
  return VALID_SESSION_ID.test(candidate) ? candidate : null;
}

const PORT = 3000;
const HOST = '0.0.0.0';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', async (req, res) => {
    const forceRefresh = req.query?.refresh === '1' || req.query?.refresh === 'true';
    const esa = await checkEsaTapAvailability(forceRefresh);
    res.json({
      status: 'ok',
      esaTapStatus: esa.ready ? 'ready' : 'degraded',
      esaTapLatencyMs: esa.latencyMs,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/query', async (req, res) => {
    try {
      const { question, supervisedRules, offlineMode } = req.body ?? {};
      const sessionId = extractSessionId(req) ?? undefined;
      if (typeof question !== 'string' || !question.trim()) {
        res.status(400).json({ error: 'Please enter an astronomy question.' });
        return;
      }
      const cleanRules = Array.isArray(supervisedRules)
        ? supervisedRules.filter((r): r is string => typeof r === 'string').slice(0, 25)
        : undefined;
      const result = await runGaiaQueryPipeline({
        sessionId,
        question: question.trim(),
        allowHeal: true,
        offlineMode: Boolean(offlineMode),
        supervisedRules: cleanRules,
      });
      res.json(result);
    } catch (error) {
      if (error instanceof AdqlValidationError) {
        res.status(400).json({ error: error.message });
        return;
      }
      const message = error instanceof Error ? error.message : 'Unexpected server error.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/execute', async (req, res) => {
    try {
      const { adql, question, allowHeal = true, offlineMode, supervisedRules } = req.body ?? {};
      const sessionId = extractSessionId(req) ?? undefined;
      if (typeof adql !== 'string' || !adql.trim()) {
        res.status(400).json({ error: 'Please provide an ADQL query to execute.' });
        return;
      }
      const cleanRules = Array.isArray(supervisedRules)
        ? supervisedRules.filter((r): r is string => typeof r === 'string').slice(0, 25)
        : undefined;
      const result = await runGaiaQueryPipeline({
        sessionId,
        adql: adql.trim(),
        question: typeof question === 'string' ? question : undefined,
        allowHeal: Boolean(allowHeal),
        offlineMode: Boolean(offlineMode),
        supervisedRules: cleanRules,
      });
      res.json(result);
    } catch (error) {
      if (error instanceof AdqlValidationError) {
        res.status(400).json({ error: error.message });
        return;
      }
      const message = error instanceof Error ? error.message : 'Unexpected server error.';
      res.status(500).json({ error: message });
    }
  });

  // Session-Isolated "GaiaQuery" Feedback & Supervised Learning Rectification Endpoints
  app.get('/api/feedback', (req, res) => {
    const sessionId = extractSessionId(req);
    if (!sessionId) {
      res.status(400).json({ error: 'Valid sessionId is required.' });
      return;
    }
    res.json(getFeedbackSnapshot(sessionId));
  });

  app.get('/api/feedback/stream', (req, res) => {
    const sessionId = extractSessionId(req);
    if (!sessionId) {
      res.status(400).json({ error: 'Valid sessionId is required.' });
      return;
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendSnapshot = (snapshot: ReturnType<typeof getFeedbackSnapshot>) => {
      res.write(`data: ${JSON.stringify(snapshot)}\n\n`);
    };

    sendSnapshot(getFeedbackSnapshot(sessionId));
    const unsubscribe = subscribeFeedbackStream(sessionId, sendSnapshot);
    const keepAlive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  app.post('/api/feedback', async (req, res) => {
    try {
      const sessionId = extractSessionId(req);
      if (!sessionId) {
        res.status(400).json({ error: 'Valid sessionId is required.' });
        return;
      }
      const {
        authorName,
        category = 'adql_error',
        message,
        suggestedCorrection,
        relatedQuestion,
        relatedAdql,
        autoRectify = true,
      } = req.body ?? {};

      if (typeof message !== 'string' || message.trim().length < 5) {
        res.status(400).json({ error: 'Please enter at least 5 characters of feedback.' });
        return;
      }

      const safeCategory: FeedbackCategory = VALID_FEEDBACK_CATEGORIES.has(category)
        ? category
        : 'general';

      let saved = addFeedback({
        sessionId,
        authorName: typeof authorName === 'string' ? authorName : undefined,
        category: safeCategory,
        message,
        suggestedCorrection:
          typeof suggestedCorrection === 'string' ? suggestedCorrection : undefined,
        relatedQuestion: typeof relatedQuestion === 'string' ? relatedQuestion : undefined,
        relatedAdql: typeof relatedAdql === 'string' ? relatedAdql : undefined,
      });

      if (autoRectify) {
        const rectification = await analyzeFeedbackAndRectify(saved);
        const updated = applyRectification(saved.id, sessionId, rectification);
        if (updated) saved = updated;
      }

      res.status(201).json({
        item: saved,
        ...getFeedbackSnapshot(sessionId),
      });
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : 'Unable to save feedback.';
      res.status(500).json({ error: errMsg });
    }
  });

  app.post('/api/feedback/:id/verify', (req, res) => {
    const sessionId = extractSessionId(req);
    if (!sessionId) {
      res.status(400).json({ error: 'Valid sessionId is required.' });
      return;
    }
    const id = req.params.id;
    const updated = verifyFeedback(id, sessionId);
    if (!updated) {
      res.status(404).json({ error: 'Feedback entry not found in this session.' });
      return;
    }
    res.json({
      item: updated,
      ...getFeedbackSnapshot(sessionId),
    });
  });

  app.post('/api/feedback/analyze', async (req, res) => {
    try {
      const {
        authorName,
        category = 'general',
        comment,
        expectedCorrection,
        queryContext,
        relatedAdql,
      } = req.body ?? {};
      const sessionId = extractSessionId(req) ?? undefined;

      if (typeof comment !== 'string' || comment.trim().length < 4) {
        res.status(400).json({ error: 'Please provide a feedback comment to analyze.' });
        return;
      }

      const mappedCategory: FeedbackCategory =
        category === 'error_report'
          ? 'adql_error'
          : category === 'accuracy_correction'
            ? 'star_data'
            : category === 'feature_feedback'
              ? 'physics_3d'
              : 'general';

      const rectification = await analyzeFeedbackAndRectify({
        id: 'session-rectify',
        sessionId,
        authorName: typeof authorName === 'string' ? authorName.slice(0, 80) : 'Observer',
        category: mappedCategory,
        message: comment.trim().slice(0, 800),
        suggestedCorrection:
          typeof expectedCorrection === 'string' ? expectedCorrection.trim().slice(0, 500) : undefined,
        relatedQuestion:
          typeof queryContext === 'string' ? queryContext.trim().slice(0, 400) : undefined,
        relatedAdql:
          typeof relatedAdql === 'string' ? relatedAdql.trim().slice(0, 1000) : undefined,
        status: 'open',
        verifications: 1,
        createdAt: new Date().toISOString(),
      });

      res.json(rectification);
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : 'AI rectification failed.';
      res.status(500).json({ error: errMsg });
    }
  });

  app.post('/api/feedback/:id/rectify', async (req, res) => {
    try {
      const sessionId = extractSessionId(req);
      if (!sessionId) {
        res.status(400).json({ error: 'Valid sessionId is required.' });
        return;
      }
      const id = req.params.id;
      const existing = getFeedbackById(id, sessionId);
      if (!existing) {
        res.status(404).json({ error: 'Feedback entry not found in this session.' });
        return;
      }
      const rectification = await analyzeFeedbackAndRectify(existing);
      const updated = applyRectification(id, sessionId, rectification);
      res.json({
        item: updated,
        ...getFeedbackSnapshot(sessionId),
      });
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : 'Rectification failed.';
      res.status(500).json({ error: errMsg });
    }
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && fs.existsSync(path.join(distDir, 'index.html')));

  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`GaiaQuery AI server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start GaiaQuery AI server:', err);
  process.exit(1);
});
