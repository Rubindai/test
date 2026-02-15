import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { pruneLogFileCache } from './logging/LogCache.js';
import {
  buildLogFilename,
  formatLogLine,
  isJsonSyntaxError,
  normalizeLogRequest,
  sanitizeClientId
} from './logging/LogNormalization.js';

import type { ClientLogState } from './logging/LogTypes.js';

export interface DevServerOptions {
  port?: number;
  host?: string;
  projectRoot?: string;
  logsDirectory?: string;
}

const DEFAULT_PORT = 8000;
const DEFAULT_HOST = '127.0.0.1';
const JSON_BODY_LIMIT = '64kb';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getLocalTimestamp(): string {
  return new Date().toISOString();
}

function parsePortCandidate(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 65_535) {
    return value;
  }

  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65_535) {
    return null;
  }

  return parsed;
}

function parseHostCandidate(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  return trimmed;
}

export function resolveServerPort(
  optionsPort: number | undefined,
  environmentPort: string | undefined = process.env.PORT
): number {
  const fromOptions = parsePortCandidate(optionsPort);
  if (fromOptions !== null) {
    return fromOptions;
  }

  const fromEnvironment = parsePortCandidate(environmentPort);
  if (fromEnvironment !== null) {
    return fromEnvironment;
  }

  return DEFAULT_PORT;
}

export function resolveServerHost(
  optionsHost: string | undefined,
  environmentHost: string | undefined = process.env.HOST
): string {
  const fromOptions = parseHostCandidate(optionsHost);
  if (fromOptions !== null) {
    return fromOptions;
  }

  const fromEnvironment = parseHostCandidate(environmentHost);
  if (fromEnvironment !== null) {
    return fromEnvironment;
  }

  return DEFAULT_HOST;
}

export function createDevServer(options: DevServerOptions = {}): express.Express {
  const projectRoot = options.projectRoot ?? path.resolve(__dirname, '../..');
  const logsDirectory = options.logsDirectory ?? path.join(projectRoot, 'logs');
  fs.mkdirSync(logsDirectory, { recursive: true });

  const app = express();
  const logFilesByClient = new Map<string, ClientLogState>();

  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use(express.static(projectRoot));

  const getLogFile = (clientId: string): string => {
    const now = Date.now();
    pruneLogFileCache(logFilesByClient, now);

    const existing = logFilesByClient.get(clientId);
    if (existing) {
      existing.lastSeenAt = now;
      return existing.filename;
    }

    const filename = path.join(logsDirectory, buildLogFilename(clientId));
    logFilesByClient.set(clientId, { filename, lastSeenAt: now });
    console.log(`\x1b[32m[Server]\x1b[0m New connection: ${filename}`);
    void fs.promises.appendFile(filename, `--- LOG START: ${getLocalTimestamp()} ---\n`).catch((error) => {
      console.error('Failed to initialize client log file', error);
    });
    return filename;
  };

  app.post('/log', (request, response) => {
    const entry = normalizeLogRequest(request.body);
    if (!entry) {
      response.status(400).json({ error: 'Invalid log payload' });
      return;
    }

    const color = entry.type === 'ERROR' ? '\x1b[31m' : entry.type === 'WARN' ? '\x1b[33m' : '\x1b[36m';
    const idLabel = `\x1b[90m[${entry.clientId.slice(0, 6)}]\x1b[0m`;
    console.log(`${idLabel} ${color}[${entry.timestamp}]\x1b[0m [${entry.type}] ${entry.message}`);

    const logFile = getLogFile(entry.clientId);
    void fs.promises.appendFile(logFile, formatLogLine(entry)).catch((error) => {
      console.error('Failed to write to client log', error);
    });

    response.sendStatus(200);
  });

  app.use(
    (error: unknown, _request: express.Request, response: express.Response, next: express.NextFunction) => {
      if (isJsonSyntaxError(error)) {
        response.status(400).json({ error: 'Invalid JSON payload' });
        return;
      }

      next(error);
    }
  );

  return app;
}

export { buildLogFilename, normalizeLogRequest, pruneLogFileCache, sanitizeClientId };

export function startDevServer(options: DevServerOptions = {}): http.Server {
  const port = resolveServerPort(options.port);
  const host = resolveServerHost(options.host);
  const app = createDevServer(options);

  const server = app.listen(port, host, () => {
    const address = server.address();
    const resolvedPort = typeof address === 'object' && address ? address.port : port;
    const hostLabel = host === '0.0.0.0' ? 'localhost' : host;
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    console.log(`\x1b[32m[Server]\x1b[0m Studio running at http://${hostLabel}:${resolvedPort}`);
    console.log(`\x1b[32m[Server]\x1b[0m Local Timezone: ${timezone}`);
  });

  return server;
}

function isExecutedDirectly(): boolean {
  const entryPoint = process.argv[1];
  if (!entryPoint) {
    return false;
  }

  return path.resolve(entryPoint) === path.resolve(fileURLToPath(import.meta.url));
}

if (isExecutedDirectly()) {
  const configuredPort = resolveServerPort(undefined);
  const configuredHost = resolveServerHost(undefined);
  const server = startDevServer({ port: configuredPort, host: configuredHost });
  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`\x1b[31m[Server]\x1b[0m ${configuredHost}:${configuredPort} is already in use.`);
      console.error(
        '\x1b[31m[Server]\x1b[0m Set PORT or HOST to another value, for example: HOST=127.0.0.1 PORT=8010 npm start'
      );
    } else {
      console.error('\x1b[31m[Server]\x1b[0m Failed to start dev server.', error);
    }
    process.exitCode = 1;
  });
}
