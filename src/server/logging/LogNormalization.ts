import type { ClientLogRequest, NormalizedClientLogRequest } from './LogTypes.js';

const MAX_MESSAGE_LENGTH = 2000;
const MAX_TYPE_LENGTH = 24;
const MAX_CLIENT_ID_LENGTH = 32;
const MAX_DATA_LENGTH = 8000;

function getLocalTimestamp(): string {
  return new Date().toISOString();
}

function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength)}...`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function sanitizeType(type: unknown): string {
  if (typeof type !== 'string') {
    return 'INFO';
  }

  const normalized = type
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  return truncateText(normalized || 'INFO', MAX_TYPE_LENGTH);
}

export function sanitizeClientId(clientId: unknown): string {
  if (typeof clientId !== 'string') {
    return 'unknown';
  }

  const normalized = clientId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return truncateText(normalized || 'unknown', MAX_CLIENT_ID_LENGTH);
}

function stringifyLogData(data: unknown): string | undefined {
  if (data === undefined) {
    return undefined;
  }

  try {
    return truncateText(JSON.stringify(data), MAX_DATA_LENGTH);
  } catch {
    return '"[unserializable]"';
  }
}

export function normalizeLogRequest(body: unknown): NormalizedClientLogRequest | null {
  if (!isRecord(body)) {
    return null;
  }

  const payload = body as ClientLogRequest;
  if (typeof payload.message !== 'string' || payload.message.trim().length === 0) {
    return null;
  }

  const normalized: NormalizedClientLogRequest = {
    type: sanitizeType(payload.type),
    message: truncateText(payload.message.trim(), MAX_MESSAGE_LENGTH),
    clientId: sanitizeClientId(payload.clientId),
    timestamp: getLocalTimestamp()
  };

  const data = stringifyLogData(payload.data);
  if (data !== undefined) {
    normalized.data = data;
  }

  return normalized;
}

export function buildLogFilename(clientId: string, createdAt = new Date()): string {
  const timestamp = createdAt.toISOString().replace(/[:.]/g, '-');
  return `client-${clientId}_${timestamp}.log`;
}

export function formatLogLine(entry: NormalizedClientLogRequest): string {
  const payloadSuffix = entry.data ? ` ${entry.data}` : '';
  return `[${entry.timestamp}] [${entry.type}] ${entry.message}${payloadSuffix}\n`;
}

export function isJsonSyntaxError(error: unknown): boolean {
  return error instanceof SyntaxError && 'body' in error;
}
