export interface ClientLogRequest {
  type?: unknown;
  message?: unknown;
  data?: unknown;
  clientId?: unknown;
}

export interface NormalizedClientLogRequest {
  type: string;
  message: string;
  data?: string;
  clientId: string;
  timestamp: string;
}

export interface ClientLogState {
  filename: string;
  lastSeenAt: number;
}
