import * as crypto from "crypto";

interface StoredSnapshot {
  buf: Buffer;
  mime: string;
  ext: string;
  expiresAt: number;
}

const SNAPSHOT_TTL_MS = 10 * 60 * 1000;
const MAX_SNAPSHOTS = 60;
const MAX_TOTAL_BYTES = 60 * 1024 * 1024;
const MAX_SINGLE_BYTES = 4 * 1024 * 1024;

const snapshots = new Map<string, StoredSnapshot>();

function pruneExpired() {
  const now = Date.now();
  for (const [key, item] of snapshots.entries()) {
    if (item.expiresAt <= now) {
      snapshots.delete(key);
    }
  }
}

function getTotalBytes(): number {
  let total = 0;
  for (const item of snapshots.values()) {
    total += item.buf.byteLength;
  }
  return total;
}

export function saveTempSnapshot(buf: Buffer, mime: string, ext: string): string {
  if (buf.byteLength > MAX_SINGLE_BYTES) {
    throw new Error("Snapshot exceeds maximum 4MB size limit.");
  }

  pruneExpired();

  // Evict oldest entries if item count or byte budget is exceeded
  while (
    snapshots.size >= MAX_SNAPSHOTS ||
    getTotalBytes() + buf.byteLength > MAX_TOTAL_BYTES
  ) {
    const oldestKey = snapshots.keys().next().value;
    if (!oldestKey) break;
    snapshots.delete(oldestKey);
  }

  const id = crypto.randomBytes(16).toString("hex");
  snapshots.set(id, {
    buf,
    mime,
    ext,
    expiresAt: Date.now() + SNAPSHOT_TTL_MS,
  });
  return id;
}

export function getTempSnapshot(id: string): StoredSnapshot | null {
  pruneExpired();
  const item = snapshots.get(id);
  if (!item || item.expiresAt <= Date.now()) {
    snapshots.delete(id);
    return null;
  }
  return item;
}
