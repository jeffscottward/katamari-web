// Minimal ambient types for Cloudflare Workers + SQLite Durable Objects + WebSocket Hibernation API
// Keeps zero external devDependencies while maintaining strict TypeScript checking in tsconfig.worker.json.

interface CfSqlStorageCursor<T = Record<string, unknown>> extends Iterable<T> {
  toArray(): T[];
  one(): T;
}

interface CfSqlStorage {
  exec<T = Record<string, unknown>>(query: string, ...bindings: unknown[]): CfSqlStorageCursor<T>;
}

interface CfDurableObjectStorage {
  readonly sql: CfSqlStorage;
  deleteAll(): Promise<void>;
  setAlarm(scheduledTime: number | Date): Promise<void>;
}

interface CfWebSocket extends WebSocket {
  accept(): void;
  serializeAttachment(attachment: unknown): void;
  deserializeAttachment(): unknown;
}

interface CfDurableObjectState {
  readonly storage: CfDurableObjectStorage;
  acceptWebSocket(ws: WebSocket, tags?: string[]): void;
  getWebSockets(tag?: string): CfWebSocket[];
  blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T>;
}

interface CfDurableObjectStub {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface CfDurableObjectId {
  toString(): string;
}

interface CfDurableObjectNamespace {
  idFromName(name: string): CfDurableObjectId;
  get(id: CfDurableObjectId): CfDurableObjectStub;
}

interface CfFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface CfResponseInit extends ResponseInit {
  webSocket?: WebSocket;
}

declare class WebSocketPair {
  0: CfWebSocket;
  1: CfWebSocket;
}

declare interface KatamariWorkerEnv {
  ASSETS: CfFetcher;
  ROOMS: CfDurableObjectNamespace;
  LEADERBOARD: CfDurableObjectNamespace;
}
