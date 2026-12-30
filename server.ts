import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  apiRouter,
  runScheduledDatabaseBackup,
  runScheduledHubtelPaymentReconciliation,
  runScheduledStaffPayroll,
  runStartupDatabaseBackupIfDue
} from './src/server/apiRouter.ts';
import { ensureDbReady } from './src/db/init.ts';
import {
  bindRequestDb,
  closeDb,
  databaseHealthCheck,
  getRuntimePool,
  isExternalPostgres,
  requestDbContext
} from './src/db/index.ts';
import { assertConfigurationSafe, config } from './src/server/config.ts';
import { logEvent, maskIpForLog, sendError } from './src/server/security.ts';
import { limiterScopes, redisHealth, closeRedis } from './src/server/redisRateLimit.ts';
import { runWithRequestContext } from './src/server/requestContext.ts';
import { flushSecurityEvents, siemHealth } from './src/server/siem.ts';
import {
  buildRobots,
  buildSitemap,
  isPrivatePath,
  PAGE_BY_PATH,
  renderHeadTags,
  resolveOrigin
} from './src/server/seoRoutes.ts';
import { ensureReportSigningKey } from './src/server/reportSigning.ts';
import { purgeExpiredSessions } from './src/server/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolvePort(): number {
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const parsed = Number(process.argv[portFlagIdx + 1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return config.port;
}

const PORT = resolvePort();

function buildHelmetOptions(): Parameters<typeof helmet>[0] {
  const isDev = !config.isProduction && config.env !== 'staging';
  const scriptSrc = isDev ? ["'self'", "'unsafe-inline'", "'unsafe-eval'"] : ["'self'"];
  const connectSrc = isDev
    ? ["'self'", 'ws:', 'wss:', 'https://api.paystack.co']
    : ["'self'", 'https://api.paystack.co'];
  return {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
        scriptSrc,
        scriptSrcAttr: ["'none'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        connectSrc,
        frameSrc: ["'self'", 'blob:', 'https://checkout.paystack.com'],
        mediaSrc: ["'self'", 'blob:', 'data:'],
        manifestSrc: ["'self'"],
        workerSrc: ["'self'", 'blob:'],
        upgradeInsecureRequests: config.isProduction ? [] : null
      }
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hsts: config.isProduction || config.env === 'staging'
      ? { maxAge: 31536000, includeSubDomains: true, preload: true }
      : false,
    noSniff: true,
    frameguard: { action: 'deny' }
  };
}

function securityHeaders(req: express.Request, res: express.Response, next: express.NextFunction) {
  const requestId = (req.header('x-request-id') || '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 64) || cryptoRandomId();
  res.setHeader('X-Request-Id', requestId);
  (req as express.Request & { requestId?: string }).requestId = requestId;
  // The DICOM viewer records dictation and the map picker asks for an
  // approximate position, so those two capabilities are limited to this
  // origin rather than disabled. Camera and payment stay locked down.
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(self), payment=(self), usb=(), serial=(), hid=(), midi=(), display-capture=()');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Download-Options', 'noopen');
  res.setHeader('Origin-Agent-Cluster', '?1');
  if (req.path.startsWith('/api')) {
    // Clinical API responses must never be retained by browsers or shared
    // intermediary caches.
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
  }
  if (isPrivatePath(req.path)) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  }
  runWithRequestContext(
    {
      requestId,
      // Only a truncated network address enters the request context, so it
      // cannot leak a full client or physician IP into logs or SIEM payloads.
      ip: maskIpForLog(req.ip || req.socket?.remoteAddress),
      path: req.path,
      method: req.method
    },
    next
  );
}

function cryptoRandomId(): string {
  return crypto.randomUUID();
}

const DANGEROUS_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function containsPrototypePollution(value: unknown, depth = 0): boolean {
  if (depth > 12 || value === null || typeof value !== 'object') return false;
  // Raw webhook and DICOM bodies are Buffers; enumerating their bytes would be
  // extremely expensive and is unnecessary for this structural check.
  if (Buffer.isBuffer(value) || ArrayBuffer.isView(value)) return false;
  if (Array.isArray(value)) {
    return value.some((item) => containsPrototypePollution(item, depth + 1));
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (DANGEROUS_JSON_KEYS.has(key)) return true;
    if (containsPrototypePollution(child, depth + 1)) return true;
  }
  return false;
}

/**
 * Defence against prototype-pollution payloads. Express parses JSON into plain
 * objects, but keys such as `__proto__` can still be merged by downstream
 * helpers, so hostile bodies are rejected before any handler sees them.
 */
function rejectPrototypePollution(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  if (req.body && containsPrototypePollution(req.body)) {
    sendError(res, 400, 'The request body contains a disallowed field name.', 'invalid_body');
    return;
  }
  next();
}

function corsAllowlist(req: express.Request, res: express.Response, next: express.NextFunction) {
  const origin = req.header('origin');
  if (!origin) {
    next();
    return;
  }
  const allowed = config.corsOrigins;
  const sameHost = (() => {
    try {
      return new URL(origin).host === (req.header('host') || '').split(',')[0].trim();
    } catch {
      return false;
    }
  })();
  if (!allowed.includes(origin) && !sameHost) {
    sendError(res, 403, 'Origin is not permitted to call this API.', 'cors_forbidden');
    return;
  }
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, X-Request-Id');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

function resolveDistDir(): string {
  const candidates = [
    path.resolve(__dirname, 'dist'),
    path.resolve(__dirname, '..', 'dist'),
    path.resolve(process.cwd(), 'dist')
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) return dir;
  }
  return candidates[0];
}

function loadHtmlTemplate(): string {
  const candidates = [
    path.join(resolveDistDir(), 'index.html'),
    path.resolve(__dirname, 'index.html'),
    path.resolve(process.cwd(), 'index.html')
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  }
  return '<!doctype html><html lang="en"><head></head><body><div id="root"></div></body></html>';
}

function injectSeoForPath(template: string, req: express.Request): string {
  const page = PAGE_BY_PATH.get(req.path);
  if (!page) {
    // Private or unknown route: never index, regardless of robots.txt.
    const cleaned = template.replace(
      /<meta name="robots"[^>]*>/i,
      '<meta name="robots" content="noindex, nofollow, noarchive" />'
    );
    return cleaned.includes('name="robots"')
      ? cleaned
      : cleaned.replace('</head>', '  <meta name="robots" content="noindex, nofollow, noarchive" />\n</head>');
  }
  const origin = resolveOrigin(req);

  let html = template
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+name="description"[^>]*>/gi, '')
    .replace(/<meta\s+name="keywords"[^>]*>/gi, '')
    .replace(/<meta\s+name="robots"[^>]*>/gi, '')
    .replace(/<meta\s+(?:property|name)="(?:og:[^"]+|twitter:[^"]+)"[^>]*>/gi, '')
    .replace(/<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>/gi, '')
    .replace(/<noscript>[\s\S]*?<\/noscript>/gi, '');

  const head = renderHeadTags(page, origin);
  html = html.replace('</head>', `  ${head}\n  </head>`);
  // Do not inject visible fallback copy into #root. On a slow connection the
  // raw prerendered text flashes before React mounts, which looks broken in a
  // clinical workspace. Metadata and structured data are still rendered.
  return html;
}

async function startServer() {
  // Fail closed before binding a port if production configuration is unsafe.
  assertConfigurationSafe(config);

  // Production readiness: the authoritative database and signing key must be
  // available at boot; we do not silently continue in a degraded mode.
  await ensureDbReady();
  await ensureReportSigningKey();
  const health = await databaseHealthCheck();
  if (!health.ok) throw new Error('Database health check failed during startup.');

  const app = express();
  app.disable('x-powered-by');
  // Flat query strings avoid the nested-object parser and its prototype
  // pollution surface. No route relies on nested query parameters.
  app.set('query parser', 'simple');
  app.set('trust proxy', config.trustProxy);

  app.use(securityHeaders);
  app.use(helmet(buildHelmetOptions()));

  // Payment webhooks and raw DICOM uploads need their exact byte bodies.
  app.use('/api/payments/paystack/webhook', express.raw({ type: '*/*', limit: '1mb' }));
  app.use(
    '/api/pacs/hybrid-node/ingest-compress',
    express.raw({ type: ['application/dicom', 'application/octet-stream'], limit: '200mb' })
  );
  // Website branding stores up to eight optimized image data URLs in one
  // payload, so the global 2 MB JSON limit is too small for this route. The
  // route remains super-admin-only; the larger parser only applies here.
  app.use('/api/system-branding', express.json({ limit: '20mb' }));
  app.use('/api/website-content', express.json({ limit: '20mb' }));
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));
  app.use('/api', rejectPrototypePollution);

  app.use('/api', corsAllowlist);

  // Request-scoped PostgreSQL connection for Row-Level Security. The runtime
  // role is non-owner and non-BYPASSRLS; settings are reset before the client
  // returns to the pool. Embedded PGlite and single-role deployments skip this
  // boundary (production validation requires split roles + RLS).
  app.use('/api', async (req, res, next) => {
    if (
      !config.rls.enforce ||
      !isExternalPostgres ||
      !config.database.adminUrl ||
      config.database.adminUrl === config.database.url
    ) {
      next();
      return;
    }
    let client;
    try {
      client = await getRuntimePool().connect();
      const requestId = (req as express.Request & { requestId?: string }).requestId || 'unknown';
      await client.query(
        "SELECT set_config('app.auth_lookup','on',false), set_config('app.platform_admin','off',false), set_config('app.public_verify','off',false), set_config('app.public_flow','off',false), set_config('app.branch_scope','all',false), set_config('app.patient_id','',false), set_config('app.role','',false), set_config('app.request_id',$1,false)",
        [requestId]
      );
    } catch (err) {
      client?.release();
      logEvent('error', 'database.request_connection_failed', {
        message: err instanceof Error ? err.message : 'unknown'
      });
      sendError(res, 503, 'Service temporarily unavailable. Please retry.', 'database_unavailable');
      return;
    }

    let cleaned = false;
    const cleanup = async () => {
      if (cleaned) return;
      cleaned = true;
      try {
        await client!.query('RESET ALL');
      } catch {
        // Connection may already be broken; destroy it rather than reuse state.
        client!.release(true);
        return;
      }
      client!.release();
    };
    res.once('finish', () => void cleanup());
    res.once('close', () => void cleanup());

    requestDbContext.run(bindRequestDb(client), next);
  });

  app.use('/api', async (req, res, next) => {
    const ip = req.ip || 'unknown';
    const apiDecision = await limiterScopes.api.consume(`${ip}:${req.path}`);
    if (!apiDecision.allowed) {
      res.setHeader('Retry-After', String(apiDecision.retryAfterSeconds));
      sendError(res, 429, 'Too many requests. Please slow down.', 'rate_limited', {
        retryAfterSeconds: apiDecision.retryAfterSeconds
      });
      return;
    }
    if (req.path.startsWith('/auth/') || req.path.startsWith('/public/')) {
      const authDecision = await limiterScopes.admin.consume(`auth-burst:${ip}`);
      if (!authDecision.allowed) {
        res.setHeader('Retry-After', String(authDecision.retryAfterSeconds));
        sendError(res, 429, 'Too many authentication requests. Please wait.', 'rate_limited', {
          retryAfterSeconds: authDecision.retryAfterSeconds
        });
        return;
      }
    }
    next();
  });

  app.get('/robots.txt', (req, res) => {
    res.type('text/plain').set('Cache-Control', 'public, max-age=3600').send(buildRobots(resolveOrigin(req)));
  });

  app.get('/sitemap.xml', (req, res) => {
    res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(buildSitemap(resolveOrigin(req)));
  });

  app.use('/api', apiRouter);

  // JSON 404 for unmatched API routes; never fall through to HTML.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'not_found' });
  });

  const template = loadHtmlTemplate();

  if (!config.serveStatic) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true'
      },
      // Custom app type: Vite must not serve its own SPA HTML before our
      // SEO-aware handler injects per-route metadata.
      appType: 'custom'
    });
    app.use(vite.middlewares);
    app.use(async (req, res, next) => {
      if (req.method !== 'GET') {
        next();
        return;
      }
      try {
        let html = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(isPrivatePath(req.path) || PAGE_BY_PATH.has(req.path) || req.path === '/' ? 200 : 404);
        res.setHeader('Cache-Control', 'no-store');
        res.type('html').send(injectSeoForPath(html, req));
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = resolveDistDir();
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          if (/\.(js|css|woff2?|png|jpg|jpeg|webp|svg)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        }
      })
    );
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      const known = PAGE_BY_PATH.has(req.path) || req.path === '/' || isPrivatePath(req.path);
      res.status(known ? 200 : 404);
      res.setHeader('Cache-Control', 'no-store');
      res.type('html').send(injectSeoForPath(template, req));
    });
  }

  // Central error handler: no stack traces or internals in responses.
  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const requestId = (req as express.Request & { requestId?: string }).requestId;
    logEvent('error', 'http.unhandled_error', {
      requestId,
      path: req.path,
      method: req.method,
      message: err instanceof Error ? err.message : 'unknown'
    });
    if (res.headersSent) return;
    const bodyErrorType = (err as { type?: string }).type;
    if (bodyErrorType === 'entity.too.large') {
      res.status(413).json({
        error: 'The uploaded image set is too large. Reduce the image sizes and try again.',
        code: 'payload_too_large'
      });
      return;
    }
    if (bodyErrorType === 'entity.parse.failed') {
      res.status(400).json({ error: 'The request body is not valid JSON.', code: 'invalid_json' });
      return;
    }
    res.status(500).json({ error: 'An unexpected error occurred. Please try again.', code: 'internal_error' });
  });

  const server = app.listen(PORT, '0.0.0.0', () => {
    logEvent('info', 'server.started', {
      port: PORT,
      environment: config.env,
      databaseDriver: health.driver
    });
  });
  // Bound slow-client and oversized-header attacks. These are connection-level
  // limits in addition to the application rate limiters.
  server.headersTimeout = 20_000;
  server.requestTimeout = 60_000;
  server.keepAliveTimeout = 5_000;
  server.maxHeadersCount = 100;
  server.maxConnections = 2_000;

  const sessionSweeper = setInterval(() => {
    purgeExpiredSessions().catch(() => {
      logEvent('warn', 'sessions.sweep_failed', {});
    });
  }, 15 * 60 * 1000);
  sessionSweeper.unref();

  const hubtelReconciliationScheduler = setInterval(() => {
    runScheduledHubtelPaymentReconciliation().catch((err) => {
      logEvent('warn', 'hubtel.reconciliation_sweep_failed', {
        message: err instanceof Error ? err.message : 'unknown'
      });
    });
  }, 10 * 60 * 1000);
  hubtelReconciliationScheduler.unref();

  const staffPayrollScheduler = setInterval(() => {
    runScheduledStaffPayroll().catch((err) => {
      logEvent('warn', 'staff_payroll.sweep_failed', {
        message: err instanceof Error ? err.message : 'unknown'
      });
    });
  }, 30 * 60 * 1000);
  staffPayrollScheduler.unref();

  // Logical PostgreSQL backups run every 12 hours with 3 local copies kept.
  // A restart only creates a startup backup when the newest dump is older than
  // 6 hours, avoiding duplicate dumps on every deploy. The first run is delayed
  // so a rolling deployment never blocks startup on a large dump.
  const firstBackup = setTimeout(() => {
    runStartupDatabaseBackupIfDue().catch((err) => {
      logEvent('warn', 'database_backup.initial_failed', {
        message: err instanceof Error ? err.message : 'unknown'
      });
    });
  }, 2 * 60 * 1000);
  firstBackup.unref();

  const databaseBackupScheduler = setInterval(() => {
    runScheduledDatabaseBackup().catch((err) => {
      logEvent('warn', 'database_backup.sweep_failed', {
        message: err instanceof Error ? err.message : 'unknown'
      });
    });
  }, 12 * 60 * 60 * 1000);
  databaseBackupScheduler.unref();

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logEvent('info', 'server.shutdown_started', { signal });
    const force = setTimeout(() => {
      logEvent('error', 'server.shutdown_forced', {});
      process.exit(1);
    }, 15_000);
    force.unref();
    server.close(async () => {
      try {
        await flushSecurityEvents(true);
        await closeRedis();
        await closeDb();
        logEvent('info', 'server.shutdown_complete', {});
        process.exit(0);
      } catch {
        process.exit(1);
      }
    });
  };

  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    logEvent('error', 'process.unhandled_rejection', {
      message: reason instanceof Error ? reason.message : String(reason)
    });
  });
  process.on('uncaughtException', (err) => {
    logEvent('error', 'process.uncaught_exception', { message: err.message });
    void shutdown('uncaughtException');
  });
}

startServer().catch((err) => {
  logEvent('error', 'server.start_failed', {
    message: err instanceof Error ? err.message : String(err)
  });
  process.exit(1);
});
