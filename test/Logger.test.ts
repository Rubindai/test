import { afterEach, describe, expect, it, vi } from 'vitest';

import { createLogCorrelationId, logger, serializeLogData } from '../src/client/utils/Logger.js';

describe('Logger utilities', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('serializes Error instances with stack and nested causes', () => {
    const rootCause = new Error('Disk unavailable');
    const error = new Error('Scene init failed', { cause: rootCause });
    const serialized = serializeLogData(error) as {
      name?: string;
      message?: string;
      stack?: string;
      cause?: { message?: string };
    };

    expect(serialized.name).toBe('Error');
    expect(serialized.message).toBe('Scene init failed');
    expect(typeof serialized.stack).toBe('string');
    expect(serialized.cause?.message).toBe('Disk unavailable');
  });

  it('serializes circular structures safely', () => {
    const payload: { id: string; self?: unknown } = { id: 'abc' };
    payload.self = payload;

    const serialized = serializeLogData(payload) as { id?: string; self?: unknown };
    expect(serialized.id).toBe('abc');
    expect(serialized.self).toBe('[Circular]');
  });

  it('creates correlation ids with prefix and uniqueness', () => {
    const first = createLogCorrelationId('scene-create');
    const second = createLogCorrelationId('scene-create');

    expect(first.startsWith('scene-create-')).toBe(true);
    expect(second.startsWith('scene-create-')).toBe(true);
    expect(first).not.toBe(second);
  });

  it('sends serialized error payloads to the log endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    logger.error('Scene Create Error', {
      correlationId: 'scene-create-test',
      error: new Error('Create failed')
    });
    await Promise.resolve();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/log');
    expect(init.method).toBe('POST');

    const payload = JSON.parse(String(init.body)) as {
      type: string;
      message: string;
      data?: { correlationId?: string; error?: { message?: string; stack?: string } };
    };
    expect(payload.type).toBe('ERROR');
    expect(payload.message).toBe('Scene Create Error');
    expect(payload.data?.correlationId).toBe('scene-create-test');
    expect(payload.data?.error?.message).toBe('Create failed');
    expect(typeof payload.data?.error?.stack).toBe('string');
  });
});
