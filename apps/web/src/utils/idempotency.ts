function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(16).slice(2, 12)}`;
}

export interface IdempotencyManager {
  getOrCreateKey(): string;
  clear(): void;
}

export function createIdempotencyManager(): IdempotencyManager {
  let currentKey: string | null = null;
  return {
    getOrCreateKey(): string {
      if (!currentKey) {
        currentKey = generateUuid();
      }
      return currentKey;
    },
    clear(): void {
      currentKey = null;
    },
  };
}
