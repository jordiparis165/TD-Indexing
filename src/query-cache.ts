import { LRUCache } from "lru-cache";

export class QueryCache<T extends {}> {
  private readonly cache: LRUCache<string, T>;

  constructor(maxEntries = 500, ttlMs = 10_000) {
    this.cache = new LRUCache<string, T>({
      max: maxEntries,
      ttl: ttlMs
    });
  }

  get(key: string): T | undefined {
    return this.cache.get(key);
  }

  set(key: string, value: T): void {
    this.cache.set(key, value);
  }

  clear(): void {
    this.cache.clear();
  }
}
