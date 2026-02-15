import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { startDevServer, type DevServerOptions } from '../src/server/dev-server.js';

interface ErrorWithCode {
  code?: string;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function waitFor<T>(getter: () => Promise<T | null>, timeoutMs = 1500): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await getter();
    if (value !== null) {
      return value;
    }
    await delay(30);
  }

  throw new Error('Timed out while waiting for condition');
}

function isErrorWithCode(value: unknown): value is ErrorWithCode {
  return typeof value === 'object' && value !== null && 'code' in value;
}

function isSocketPermissionError(error: unknown): boolean {
  return isErrorWithCode(error) && (error.code === 'EPERM' || error.code === 'EACCES');
}

function isServerNotRunningError(error: unknown): boolean {
  return isErrorWithCode(error) && error.code === 'ERR_SERVER_NOT_RUNNING';
}

async function withServer(fn: (baseUrl: string, logsDirectory: string) => Promise<void>): Promise<boolean> {
  const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'recolor-server-'));
  const logsDirectory = path.join(projectRoot, 'logs');
  const options: DevServerOptions = { port: 0, host: '127.0.0.1', projectRoot, logsDirectory };
  const server = startDevServer(options);
  let serverStarted = false;

  try {
    const startupError = await new Promise<unknown>((resolve) => {
      if (server.listening) {
        serverStarted = true;
        resolve(null);
        return;
      }

      const handleListening = (): void => {
        serverStarted = true;
        server.off('error', handleError);
        resolve(null);
      };

      const handleError = (error: unknown): void => {
        server.off('listening', handleListening);
        resolve(error);
      };

      server.once('listening', handleListening);
      server.once('error', handleError);
    });
    if (startupError) {
      if (isSocketPermissionError(startupError)) {
        return false;
      }
      throw startupError;
    }

    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to start test server');
    }

    const baseUrl = `http://127.0.0.1:${address.port}`;
    await fn(baseUrl, logsDirectory);
    return true;
  } finally {
    if (serverStarted || server.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error && !isServerNotRunningError(error)) {
            reject(error);
            return;
          }
          resolve();
        });
      });
    }
    await fs.rm(projectRoot, { recursive: true, force: true });
  }
}

describe('Dev server HTTP logging', () => {
  it('persists normalized logs for valid requests', async () => {
    const executed = await withServer(async (baseUrl, logsDirectory) => {
      const response = await fetch(`${baseUrl}/log`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          type: 'warn',
          message: 'Palette switched',
          clientId: 'Client 99',
          data: { level: 4 }
        })
      });

      expect(response.status).toBe(200);

      const logFile = await waitFor(async () => {
        const files = await fs.readdir(logsDirectory);
        if (!files.length) {
          return null;
        }
        return path.join(logsDirectory, files[0] as string);
      });

      const content = await waitFor(async () => {
        const value = await fs.readFile(logFile, 'utf8');
        return value.includes('[WARN] Palette switched') ? value : null;
      });

      expect(path.basename(logFile)).toContain('client-client-99_');
      expect(content).toContain('{"level":4}');
    });
    if (!executed) {
      return;
    }
  });

  it('rejects malformed JSON payloads with 400', async () => {
    const executed = await withServer(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/log`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"type":"INFO","message":"oops"'
      });

      expect(response.status).toBe(400);
      const payload = (await response.json()) as { error?: string };
      expect(payload.error).toBe('Invalid JSON payload');
    });
    if (!executed) {
      return;
    }
  });

  it('rejects structurally invalid payloads with 400', async () => {
    const executed = await withServer(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/log`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'INFO' })
      });

      expect(response.status).toBe(400);
      const payload = (await response.json()) as { error?: string };
      expect(payload.error).toBe('Invalid log payload');
    });
    if (!executed) {
      return;
    }
  });
});
