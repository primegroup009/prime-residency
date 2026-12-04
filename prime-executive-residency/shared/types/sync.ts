export type SyncOperationType =
  | 'property.upsert'
  | 'booking.create'
  | 'booking.status_change'
  | 'finance.transaction'
  | 'cms.draft_update';

export type SyncItemStatus =
  | 'queued_offline'
  | 'syncing'
  | 'synced'
  | 'conflict'
  | 'failed';

export interface OfflineSyncQueueItem {
  clientTxnId: string;
  operation: SyncOperationType;
  entityType: string;
  entityRef: string;
  payload: Record<string, unknown>;
  baseServerUpdatedAt: string | null;
  createdByEmail: string;
  clientCreatedAt: string;
  status: SyncItemStatus;
  conflictServerState?: Record<string, unknown>;
  conflictReason?: string;
  syncedAt?: string;
}

export interface SyncHistoryRecord {
  batchId: string;
  triggeredAt: string;
  pushedCount: number;
  conflictsCount: number;
  status: 'completed' | 'completed_with_conflicts' | 'failed';
  notes: string;
}
