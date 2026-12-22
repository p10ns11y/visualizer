const DB_NAME = "visualizer-blobs-v1";
const STORE_NAME = "blobs";
const DB_VERSION = 1;

export type DiagramBlobInput = {
  mimeType: string;
  content: string;
};

export type DiagramBlobRecord = DiagramBlobInput & {
  fileId: string;
  updatedAt: number;
};

const memoryStore = new Map<string, DiagramBlobRecord>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== "undefined" && indexedDB !== null;
}

function openBlobDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "fileId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed."));
  });
}

export async function putDiagramBlob(fileId: string, blob: DiagramBlobInput): Promise<void> {
  const record: DiagramBlobRecord = {
    fileId,
    mimeType: blob.mimeType,
    content: blob.content,
    updatedAt: Date.now(),
  };

  if (!hasIndexedDb()) {
    memoryStore.set(fileId, record);
    return;
  }

  try {
    const db = await openBlobDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed."));
    });
    db.close();
  } catch {
    memoryStore.set(fileId, record);
  }
}

export async function getDiagramBlob(fileId: string): Promise<DiagramBlobRecord | null> {
  if (!hasIndexedDb()) {
    return memoryStore.get(fileId) ?? null;
  }

  try {
    const db = await openBlobDb();
    const result = await new Promise<DiagramBlobRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(fileId);
      req.onsuccess = () => resolve((req.result as DiagramBlobRecord | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB read failed."));
    });
    db.close();
    return result ?? memoryStore.get(fileId) ?? null;
  } catch {
    return memoryStore.get(fileId) ?? null;
  }
}

export async function deleteDiagramBlob(fileId: string): Promise<void> {
  memoryStore.delete(fileId);
  if (!hasIndexedDb()) return;

  try {
    const db = await openBlobDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB delete failed."));
    });
    db.close();
  } catch {
    // Fallback already removed from memoryStore.
  }
}

const SCRIPT_TAG_RE = /<script\b[^>]*>[\s\S]*?<\/script\s*>|<script\b[^>]*>/gi;
const EVENT_HANDLER_RE = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const JS_URI_RE =
  /\b(href|src|action|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*'|javascript:[^\s>]+)/gi;
const EMBED_TAG_RE = /<(?:iframe|object|embed)\b[^>]*>/i;

export function hasScripts(html: string): boolean {
  SCRIPT_TAG_RE.lastIndex = 0;
  EVENT_HANDLER_RE.lastIndex = 0;
  JS_URI_RE.lastIndex = 0;
  return SCRIPT_TAG_RE.test(html) || EVENT_HANDLER_RE.test(html) || JS_URI_RE.test(html) || EMBED_TAG_RE.test(html);
}

export function sanitizeHtmlCard(html: string): string {
  return html.replace(SCRIPT_TAG_RE, "").replace(EVENT_HANDLER_RE, "").replace(JS_URI_RE, '$1="#"');
}
