import type { ClientLogState } from './LogTypes.js';

export const CLIENT_LOG_CACHE_TTL_MS = 30 * 60 * 1000;
export const MAX_ACTIVE_CLIENT_LOGS = 500;

export function pruneLogFileCache(logFilesByClient: Map<string, ClientLogState>, now = Date.now()): void {
  logFilesByClient.forEach((entry, clientId) => {
    if (now - entry.lastSeenAt > CLIENT_LOG_CACHE_TTL_MS) {
      logFilesByClient.delete(clientId);
    }
  });

  if (logFilesByClient.size <= MAX_ACTIVE_CLIENT_LOGS) {
    return;
  }

  const overflow = logFilesByClient.size - MAX_ACTIVE_CLIENT_LOGS;
  const oldestClients = Array.from(logFilesByClient.entries())
    .sort((left, right) => left[1].lastSeenAt - right[1].lastSeenAt)
    .slice(0, overflow);

  oldestClients.forEach(([clientId]) => {
    logFilesByClient.delete(clientId);
  });
}
