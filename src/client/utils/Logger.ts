export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3
}

const MAX_SERIALIZE_DEPTH = 6;
const MAX_SERIALIZE_KEYS = 64;
let correlationCounter = 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function createLogCorrelationId(prefix = 'log'): string {
  correlationCounter = (correlationCounter + 1) % 1_000_000;
  return `${prefix}-${Date.now().toString(36)}-${correlationCounter.toString(36)}`;
}

function serializeError(error: Error, depth: number, seen: WeakSet<object>): Record<string, unknown> {
  const normalized: Record<string, unknown> = {
    name: error.name,
    message: error.message
  };

  if (typeof error.stack === 'string' && error.stack.length > 0) {
    normalized.stack = error.stack;
  }

  const errorWithCause = error as Error & { cause?: unknown; code?: unknown };
  if (errorWithCause.cause !== undefined) {
    normalized.cause = serializeLogData(errorWithCause.cause, depth + 1, seen);
  }

  if (typeof errorWithCause.code === 'string' || typeof errorWithCause.code === 'number') {
    normalized.code = errorWithCause.code;
  }

  const entries = Object.entries(error as unknown as Record<string, unknown>)
    .filter(([key]) => !['name', 'message', 'stack', 'cause', 'code'].includes(key))
    .slice(0, MAX_SERIALIZE_KEYS);

  entries.forEach(([key, value]) => {
    normalized[key] = serializeLogData(value, depth + 1, seen);
  });

  return normalized;
}

export function serializeLogData(value: unknown, depth = 0, seen: WeakSet<object> = new WeakSet()): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (value instanceof Error) {
    return serializeError(value, depth, seen);
  }

  if (depth >= MAX_SERIALIZE_DEPTH) {
    return '[Truncated]';
  }

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'bigint') {
    return value.toString();
  }

  if (typeof value === 'function') {
    return `[Function ${value.name || 'anonymous'}]`;
  }

  if (typeof value === 'symbol') {
    return value.toString();
  }

  if (!isRecord(value)) {
    return String(value);
  }

  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((entry) => serializeLogData(entry, depth + 1, seen));
  }

  const normalized: Record<string, unknown> = {};
  Object.entries(value)
    .slice(0, MAX_SERIALIZE_KEYS)
    .forEach(([key, nestedValue]) => {
      normalized[key] = serializeLogData(nestedValue, depth + 1, seen);
    });

  return normalized;
}

class Logger {
  level: LogLevel;

  private readonly clientId: string;

  constructor() {
    this.level = LogLevel.DEBUG;
    this.clientId = `${Math.random().toString(36).slice(2, 15)}${Math.random().toString(36).slice(2, 15)}`;
    if (typeof window !== 'undefined') {
      this.setupGlobalHandlers();
    }
  }

  private format(level: keyof typeof LogLevel, message: string): string {
    return `[${level}] ${message}`;
  }

  private async logToServer(type: keyof typeof LogLevel, message: string, data?: unknown): Promise<void> {
    const normalizedData = data === undefined ? undefined : serializeLogData(data);

    try {
      await fetch('/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, message, data: normalizedData, clientId: this.clientId })
      });
    } catch {
      // No-op when local log server is down.
    }
  }

  debug(message: string, data?: unknown): void {
    if (this.level <= LogLevel.DEBUG) {
      console.debug(this.format('DEBUG', message), data);
      void this.logToServer('DEBUG', message, data);
    }
  }

  info(message: string, data?: unknown): void {
    if (this.level <= LogLevel.INFO) {
      console.info(this.format('INFO', message), data);
      void this.logToServer('INFO', message, data);
    }
  }

  warn(message: string, data?: unknown): void {
    if (this.level <= LogLevel.WARN) {
      console.warn(this.format('WARN', message), data);
      void this.logToServer('WARN', message, data);
    }
  }

  error(message: string, data?: unknown): void {
    if (this.level <= LogLevel.ERROR) {
      console.error(this.format('ERROR', message), data);
      void this.logToServer('ERROR', message, data);
    }
  }

  private setupGlobalHandlers(): void {
    if (typeof window === 'undefined') {
      return;
    }

    window.addEventListener('error', (event: ErrorEvent) => {
      const correlationId = createLogCorrelationId('global-error');
      void this.logToServer('ERROR', `Global: ${event.message}`, {
        correlationId,
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
        error: serializeLogData(event.error)
      });
    });

    window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
      const correlationId = createLogCorrelationId('unhandled-rejection');
      const reason = event.reason instanceof Error ? event.reason.message : String(event.reason);
      void this.logToServer('ERROR', `Unhandled Rejection: ${reason}`, {
        correlationId,
        reason: serializeLogData(event.reason)
      });
    });
  }
}

export const logger = new Logger();
