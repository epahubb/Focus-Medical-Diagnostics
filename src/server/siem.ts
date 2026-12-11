import { config } from './config.ts';
import { logEvent, redactForLog, sha256Hex } from './security.ts';
import { getRequestContext } from './requestContext.ts';

/**
 * Security-event pipeline.
 *
 * Events are deliberately separate from clinical audit records. Only safe
 * identifiers/hashes and classifications are sent; callers must never include
 * patient names, free-text clinical content, tokens or DICOM data.
 */

export type SecuritySeverity = 'info' | 'low' | 'medium' | 'high' | 'critical';

export interface SecurityEvent {
  eventId: string;
  timestamp: string;
  service: string;
  environment: string;
  event: string;
  category: string;
  severity: SecuritySeverity;
  requestId?: string;
  actorUserId?: string;
  tenantId?: string;
  sourceIpHash?: string;
  outcome?: string;
  fields: Record<string, unknown>;
}

const queue: SecurityEvent[] = [];
let flushing = false;
let lastSuccessAt: string | null = null;
let lastError: string | null = null;
let sentCount = 0;
let droppedCount = 0;

function categoryOf(event: string): string {
  if (event.startsWith('auth.') || event.startsWith('mfa.') || event.startsWith('session.')) return 'authentication';
  if (event.startsWith('tenant.') || event.startsWith('authorization.')) return 'authorization';
  if (event.startsWith('payment.') || event.startsWith('finance.')) return 'financial';
  if (event.startsWith('report.') || event.startsWith('clinical.')) return 'clinical_integrity';
  if (event.startsWith('upload.')) return 'file_security';
  if (event.startsWith('pacs.')) return 'imaging';
  if (event.startsWith('backup.') || event.startsWith('database.')) return 'availability';
  if (event.startsWith('admin.')) return 'administration';
  return 'operations';
}

export function correlationId(): string {
  const ctx = getRequestContext();
  return ctx?.requestId || `evt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function emitSecurityEvent(
  event: string,
  severity: SecuritySeverity,
  fields: Record<string, unknown> = {}
): Promise<void> {
  if (!config.siem.enabled) return;
  const ctx = getRequestContext();
  const safeFields = redactForLog(fields) as Record<string, unknown>;
  const securityEvent: SecurityEvent = {
    eventId: correlationId(),
    timestamp: new Date().toISOString(),
    service: config.siem.serviceName,
    environment: config.env,
    event,
    category: categoryOf(event),
    severity,
    requestId: ctx?.requestId,
    actorUserId: ctx?.userId,
    tenantId: ctx?.tenantId,
    sourceIpHash: ctx?.ip ? sha256Hex(ctx.ip) : undefined,
    outcome: typeof safeFields.outcome === 'string' ? safeFields.outcome : undefined,
    fields: safeFields
  };
  // Also produce an operational log line for local debugging. SIEM transport is
  // independent and must be verified separately.
  logEvent(severity === 'critical' || severity === 'high' ? 'error' : 'warn', event, {
    category: securityEvent.category,
    severity,
    ...safeFields
  });

  if (queue.length >= 500) {
    queue.shift();
    droppedCount += 1;
  }
  queue.push(securityEvent);
  void flushSecurityEvents();
}

function toOtlp(events: SecurityEvent[]): Record<string, unknown> {
  return {
    resourceLogs: [
      {
        resource: {
          attributes: [
            { key: 'service.name', value: { stringValue: config.siem.serviceName } },
            { key: 'deployment.environment', value: { stringValue: config.env } }
          ]
        },
        scopeLogs: [
          {
            scope: { name: 'fmdghana.security' },
            logRecords: events.map((event) => ({
              timeUnixNano: String(new Date(event.timestamp).getTime() * 1_000_000),
              severityText: event.severity.toUpperCase(),
              body: { stringValue: event.event },
              attributes: Object.entries({
                category: event.category,
                requestId: event.requestId,
                actorUserId: event.actorUserId,
                tenantId: event.tenantId,
                sourceIpHash: event.sourceIpHash,
                outcome: event.outcome,
                ...event.fields
              })
                .filter(([, value]) => value !== undefined && value !== null)
                .map(([key, value]) => ({
                  key,
                  value:
                    typeof value === 'number'
                      ? { doubleValue: value }
                      : typeof value === 'boolean'
                        ? { boolValue: value }
                        : { stringValue: String(value) }
                }))
            }))
          }
        ]
      }
    ]
  };
}

async function postJson(url: string, payload: unknown, authToken?: string): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.siem.timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {})
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`SIEM HTTP ${res.status}`);
  } finally {
    clearTimeout(timer);
  }
}

export async function flushSecurityEvents(force = false): Promise<void> {
  if (!config.siem.enabled || flushing || queue.length === 0) {
    if (force && !config.siem.enabled) {
      logEvent('warn', 'siem.not_configured', {});
    }
    return;
  }
  flushing = true;
  const batch = queue.splice(0, 50);
  try {
    if (config.siem.httpUrl) {
      await postJson(config.siem.httpUrl, { events: batch }, config.siem.authToken || undefined);
    }
    if (config.siem.otlpHttpEndpoint) {
      await postJson(config.siem.otlpHttpEndpoint, toOtlp(batch), config.siem.authToken || undefined);
    }
    sentCount += batch.length;
    lastSuccessAt = new Date().toISOString();
    lastError = null;
  } catch (err) {
    // Requeue once; drop if the destination remains unavailable to avoid
    // unbounded memory growth. Failure is visible via health/logs.
    lastError = err instanceof Error ? err.message : 'unknown';
    if (batch.length + queue.length < 1000) queue.unshift(...batch);
    else droppedCount += batch.length;
    logEvent('error', 'siem.transport_failed', { message: lastError, batchSize: batch.length });
  } finally {
    flushing = false;
  }
}

setInterval(() => {
  void flushSecurityEvents();
}, 2000).unref?.();

export function siemHealth(): {
  enabled: boolean;
  queued: number;
  sent: number;
  dropped: number;
  lastSuccessAt: string | null;
  lastError: string | null;
  destination: 'http' | 'otlp' | 'http+otlp' | 'none';
} {
  const destination = config.siem.httpUrl
    ? config.siem.otlpHttpEndpoint
      ? 'http+otlp'
      : 'http'
    : config.siem.otlpHttpEndpoint
      ? 'otlp'
      : 'none';
  return {
    enabled: config.siem.enabled,
    queued: queue.length,
    sent: sentCount,
    dropped: droppedCount,
    lastSuccessAt,
    lastError,
    destination
  };
}
