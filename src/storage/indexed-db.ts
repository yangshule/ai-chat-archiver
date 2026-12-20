import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { NormalizedConversation } from '../types/conversation';

export interface MediaBlobRecord {
  blobKey: string;
  mimeType: string;
  blob: Blob;
  createdAt: number;
}

export interface BatchJobRecord {
  jobId: string;
  status: 'idle' | 'running' | 'paused' | 'completed' | 'cancelled' | 'error';
  updatedAt: number;
  payload: unknown;
}

export interface PrintJobRecord {
  jobId: string;
  conversation: NormalizedConversation;
  conversations?: NormalizedConversation[];
  batchTitle?: string;
  options: Record<string, unknown>;
  mediaDataUrls: Record<string, string>;
  mediaDataUrlsByConv?: Record<string, Record<string, string>>;
  createdAt: number;
}

interface ArchiverDBSchema extends DBSchema {
  conversations: {
    key: string;
    value: NormalizedConversation;
    indexes: { 'by-platform': string; 'by-captured': number };
  };
  mediaBlobs: {
    key: string;
    value: MediaBlobRecord;
  };
  batchJobs: {
    key: string;
    value: BatchJobRecord;
  };
  printJobs: {
    key: string;
    value: PrintJobRecord;
  };
}

let dbPromise: Promise<IDBPDatabase<ArchiverDBSchema>> | null = null;

export async function getDB(): Promise<IDBPDatabase<ArchiverDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<ArchiverDBSchema>('ai-chat-archiver', 1, {
      upgrade(db) {
        const convStore = db.createObjectStore('conversations', { keyPath: 'id' });
        convStore.createIndex('by-platform', 'platform');
        convStore.createIndex('by-captured', 'capturedAt');
        db.createObjectStore('mediaBlobs', { keyPath: 'blobKey' });
        db.createObjectStore('batchJobs', { keyPath: 'jobId' });
        db.createObjectStore('printJobs', { keyPath: 'jobId' });
      }
    });
  }
  return dbPromise;
}

export async function saveConversation(conv: NormalizedConversation): Promise<void> {
  const db = await getDB();
  await db.put('conversations', conv);
}

export async function saveMediaBlob(blobKey: string, blob: Blob, mimeType?: string): Promise<void> {
  const db = await getDB();
  await db.put('mediaBlobs', {
    blobKey,
    blob,
    mimeType: mimeType || blob.type || 'application/octet-stream',
    createdAt: Date.now()
  });
}

export async function getMediaBlob(blobKey: string): Promise<MediaBlobRecord | undefined> {
  const db = await getDB();
  return db.get('mediaBlobs', blobKey);
}

export async function savePrintJob(job: PrintJobRecord): Promise<void> {
  const db = await getDB();
  await db.put('printJobs', job);
}

export async function getPrintJob(jobId: string): Promise<PrintJobRecord | undefined> {
  const db = await getDB();
  return db.get('printJobs', jobId);
}

export async function deletePrintJob(jobId: string): Promise<void> {
  const db = await getDB();
  await db.delete('printJobs', jobId);
}

export async function getConversation(id: string): Promise<NormalizedConversation | undefined> {
  const db = await getDB();
  return db.get('conversations', id);
}

export async function saveBatchJob(job: BatchJobRecord): Promise<void> {
  const db = await getDB();
  await db.put('batchJobs', job);
}

export async function getBatchJob(jobId: string): Promise<BatchJobRecord | undefined> {
  const db = await getDB();
  return db.get('batchJobs', jobId);
}

export async function getLatestBatchJob(): Promise<BatchJobRecord | undefined> {
  const db = await getDB();
  const all = await db.getAll('batchJobs');
  all.sort((a, b) => b.updatedAt - a.updatedAt);
  return all[0];
}

export async function clearAllLocalData(): Promise<void> {
  const db = await getDB();
  await Promise.all([
    db.clear('conversations'),
    db.clear('mediaBlobs'),
    db.clear('batchJobs'),
    db.clear('printJobs')
  ]);
}
