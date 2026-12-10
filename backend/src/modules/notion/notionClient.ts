import { Client } from "@notionhq/client";
import { env } from "../../config/env.js";

export interface RetryOptions {
  maxRetries?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  factor?: number;
  jitter?: boolean;
  onRetry?: (attempt: number, error: unknown, delayMs: number) => void;
}

export function isRetryableNotionError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const err = error as Record<string, unknown>;
  const status = typeof err.status === "number" ? err.status : undefined;
  const code = typeof err.code === "string" ? err.code : undefined;
  const message = typeof err.message === "string" ? err.message : "";

  if (status !== undefined) {
    if (status === 400 || status === 401 || status === 403 || status === 404) {
      return false;
    }
    if (status === 429 || (status >= 500 && status <= 504)) {
      return true;
    }
  }

  if (code) {
    if (code === "rate_limited" || code === "service_unavailable" || code === "internal_server_error") {
      return true;
    }
    if (code === "validation_error" || code === "unauthorized" || code === "object_not_found") {
      return false;
    }
    if (["ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN"].includes(code)) {
      return true;
    }
  }

  if (message.includes("fetch failed") || message.includes("socket hang up") || message.includes("timeout")) {
    return true;
  }

  return false;
}

export async function withRetry<T>(
  operation: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const maxRetries = options.maxRetries ?? 3;
  const initialDelayMs = options.initialDelayMs ?? 500;
  const maxDelayMs = options.maxDelayMs ?? 8000;
  const factor = options.factor ?? 2;
  const useJitter = options.jitter ?? true;

  let attempt = 0;

  while (true) {
    try {
      return await operation();
    } catch (err: unknown) {
      attempt++;
      if (!isRetryableNotionError(err) || attempt > maxRetries) {
        throw err;
      }

      let delayMs = initialDelayMs * Math.pow(factor, attempt - 1);
      const errObj = err as Record<string, unknown>;
      if (typeof errObj.retryAfter === "number") {
        delayMs = errObj.retryAfter * 1000;
      }

      if (useJitter) {
        const jitter = Math.random() * (delayMs * 0.25);
        delayMs = Math.min(delayMs + jitter, maxDelayMs);
      } else {
        delayMs = Math.min(delayMs, maxDelayMs);
      }

      if (options.onRetry) {
        options.onRetry(attempt, err, delayMs);
      }

      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

/**
 * Sequential Rate Limiter honoring Notion's 3 requests/sec guideline.
 */
export class RateLimiter {
  private minIntervalMs: number;
  private lastExecutedTime = 0;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(options: { requestsPerSecond?: number } = {}) {
    const rps = options.requestsPerSecond ?? 3;
    this.minIntervalMs = Math.ceil(1000 / rps);
  }

  public async schedule<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue = this.queue
        .then(async () => {
          const now = Date.now();
          const elapsed = now - this.lastExecutedTime;
          if (elapsed < this.minIntervalMs) {
            await new Promise((r) => setTimeout(r, this.minIntervalMs - elapsed));
          }
          this.lastExecutedTime = Date.now();
          return fn();
        })
        .then(resolve)
        .catch(reject);
    });
  }
}

export interface ResilientNotionOptions {
  apiKey?: string | undefined;
  client?: Client | undefined;
  requestsPerSecond?: number | undefined;
  maxRetries?: number | undefined;
  initialDelayMs?: number | undefined;
}

export class ResilientNotionClient {
  public readonly rawClient: Client;
  private rateLimiter: RateLimiter;
  private retryOptions: RetryOptions;
  private dataSourceIdCache: Map<string, string> = new Map();

  constructor(options: ResilientNotionOptions = {}) {
    const apiKey = options.apiKey ?? env.NOTION_API_KEY ?? "";
    this.rawClient = options.client || new Client({ auth: apiKey });
    this.rateLimiter = new RateLimiter({ requestsPerSecond: options.requestsPerSecond ?? 3 });
    this.retryOptions = {
      maxRetries: options.maxRetries ?? 3,
      initialDelayMs: options.initialDelayMs ?? 500,
    };
  }

  public async execute<T>(operation: (client: Client) => Promise<T>): Promise<T> {
    return this.rateLimiter.schedule(() => withRetry(() => operation(this.rawClient), this.retryOptions));
  }

  public async getDataSourceId(databaseId: string): Promise<string> {
    const cached = this.dataSourceIdCache.get(databaseId);
    if (cached) return cached;

    try {
      const db: any = await this.retrieveDatabase({ database_id: databaseId });
      const dsId = db.data_sources?.[0]?.id;
      if (dsId) {
        this.dataSourceIdCache.set(databaseId, dsId);
        return dsId;
      }
    } catch {
      // Fallback to treating databaseId directly as dataSourceId
    }
    return databaseId;
  }

  public async queryDatabase(
    databaseId: string,
    params: Omit<Parameters<Client["dataSources"]["query"]>[0], "data_source_id"> = {}
  ) {
    const dataSourceId = await this.getDataSourceId(databaseId);
    return this.execute((client) =>
      client.dataSources.query({
        data_source_id: dataSourceId,
        ...params,
      })
    );
  }

  public async queryAllPages(
    databaseId: string,
    params: Omit<Parameters<Client["dataSources"]["query"]>[0], "data_source_id" | "start_cursor"> = {}
  ): Promise<any[]> {
    const results: any[] = [];
    let cursor: string | undefined = undefined;

    do {
      const response: any = await this.queryDatabase(databaseId, {
        ...params,
        ...(cursor ? { start_cursor: cursor } : {}),
      });
      if (Array.isArray(response.results)) {
        results.push(...response.results);
      }
      cursor = response.has_more ? response.next_cursor : undefined;
    } while (cursor);

    return results;
  }

  public async createPage(params: Parameters<Client["pages"]["create"]>[0]) {
    return this.execute((client) => client.pages.create(params));
  }

  public async updatePage(params: Parameters<Client["pages"]["update"]>[0]) {
    return this.execute((client) => client.pages.update(params));
  }

  public async retrieveDatabase(params: Parameters<Client["databases"]["retrieve"]>[0]) {
    return this.execute((client) => client.databases.retrieve(params));
  }

  public async updateDatabase(params: Parameters<Client["databases"]["update"]>[0]) {
    return this.execute((client) => client.databases.update(params));
  }

  public async createDatabase(params: Parameters<Client["databases"]["create"]>[0]) {
    return this.execute((client) => client.databases.create(params));
  }
}

let defaultClientInstance: ResilientNotionClient | null = null;

export function getNotionClient(): ResilientNotionClient {
  if (!defaultClientInstance) {
    defaultClientInstance = new ResilientNotionClient({
      apiKey: env.NOTION_API_KEY,
      requestsPerSecond: 3,
      maxRetries: 3,
    });
  }
  return defaultClientInstance;
}
