import { describe, expect, it } from 'vitest';

import {
  buildLogFilename,
  normalizeLogRequest,
  pruneLogFileCache,
  resolveServerHost,
  resolveServerPort,
  sanitizeClientId
} from '../src/server/dev-server.js';

describe('Dev server log normalization', () => {
  it('normalizes valid client log payloads', () => {
    const normalized = normalizeLogRequest({
      type: 'warn',
      message: '  Painter reached checkpoint  ',
      clientId: 'Client 01',
      data: { level: 2, status: 'ok' }
    });

    expect(normalized).not.toBeNull();
    if (!normalized) {
      return;
    }

    expect(normalized.type).toBe('WARN');
    expect(normalized.message).toBe('Painter reached checkpoint');
    expect(normalized.clientId).toBe('client-01');
    expect(normalized.data).toBe('{"level":2,"status":"ok"}');
    expect(normalized.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('rejects payloads without a string message', () => {
    expect(normalizeLogRequest({ type: 'INFO' })).toBeNull();
    expect(normalizeLogRequest({ type: 'INFO', message: '' })).toBeNull();
    expect(normalizeLogRequest({ type: 'INFO', message: 42 })).toBeNull();
  });

  it('sanitizes and bounds identifiers and filenames', () => {
    expect(sanitizeClientId(undefined)).toBe('unknown');
    expect(sanitizeClientId('  AB c!@#$%  ')).toBe('ab-c');

    const timestamp = new Date('2026-01-02T03:04:05.678Z');
    expect(buildLogFilename('ab-c', timestamp)).toBe('client-ab-c_2026-01-02T03-04-05-678Z.log');
  });

  it('truncates oversized message and payload data', () => {
    const normalized = normalizeLogRequest({
      type: 'debug',
      message: 'x'.repeat(3000),
      clientId: 'test',
      data: { payload: 'y'.repeat(9000) }
    });

    expect(normalized).not.toBeNull();
    if (!normalized) {
      return;
    }

    expect(normalized.message.length).toBeLessThanOrEqual(2003);
    expect(normalized.message.endsWith('...')).toBe(true);
    expect(normalized.data?.length).toBeLessThanOrEqual(8003);
    expect(normalized.data?.endsWith('...')).toBe(true);
  });

  it('prunes stale client cache entries by last-seen timestamp', () => {
    const now = 10_000 + 30 * 60 * 1000 + 1;
    const cache = new Map<string, { filename: string; lastSeenAt: number }>([
      ['active', { filename: 'active.log', lastSeenAt: now - 60_000 }],
      ['stale', { filename: 'stale.log', lastSeenAt: 0 }]
    ]);

    pruneLogFileCache(cache, now);

    expect(cache.has('active')).toBe(true);
    expect(cache.has('stale')).toBe(false);
  });

  it('resolves server port from options first, then environment, then default', () => {
    expect(resolveServerPort(3322, '4567')).toBe(3322);
    expect(resolveServerPort(undefined, '4567')).toBe(4567);
    expect(resolveServerPort(undefined, undefined)).toBe(8000);
  });

  it('ignores invalid port candidates and falls back safely', () => {
    expect(resolveServerPort(-1, '4567')).toBe(4567);
    expect(resolveServerPort(undefined, 'not-a-port')).toBe(8000);
    expect(resolveServerPort(undefined, '70000')).toBe(8000);
  });

  it('resolves server host from options first, then environment, then default', () => {
    expect(resolveServerHost('0.0.0.0', '127.0.0.1')).toBe('0.0.0.0');
    expect(resolveServerHost(undefined, 'localhost')).toBe('localhost');
    expect(resolveServerHost(undefined, undefined)).toBe('127.0.0.1');
  });

  it('ignores invalid host candidates and falls back safely', () => {
    expect(resolveServerHost('', '127.0.0.1')).toBe('127.0.0.1');
    expect(resolveServerHost('   ', 'localhost')).toBe('localhost');
    expect(resolveServerHost(undefined, '')).toBe('127.0.0.1');
  });
});
