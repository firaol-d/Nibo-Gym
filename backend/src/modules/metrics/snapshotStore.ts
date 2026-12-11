import * as crypto from "crypto";

interface StoredSnapshot {
  buf: Buffer;
  mime: string;
  ext: string;
  expiresAt: number;
}

const SNAPSHOT_TTL_MS = 10 * 60 * 1000;
const snapshots = new Map<string, StoredSnapshot>();

function pruneExpired() {
  const now = Date.now();
  for (const [key, item] of snapshots.entries()) {
    if (item.expiresAt <= now) {
      snapshots.delete(key);
    }
  }
}

export function saveTempSnapshot(buf: Buffer, mime: string, ext: string): string {
  pruneExpired();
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
