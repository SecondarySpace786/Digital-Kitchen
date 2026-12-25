import type { Schedule } from "@/lib/backup/schedule";
import type { BackupEntry, createBackup } from "@/services/backup.service";
import type { RestorePreview, RestoreResult } from "@/services/restore.service";

export type { BackupEntry, RestorePreview, RestoreResult, Schedule };
export type CreatedBackup = Awaited<ReturnType<typeof createBackup>>;

export interface Overview {
  groups: Array<{ title: string; items: Array<{ label: string; count: number }> }>;
  storage: {
    kind: "cloudinary" | "local" | null;
    records: number;
    images: number;
    storedBackups: number;
    estimatedBytes: number;
    lastBackup: string | null;
    lastFailure: string | null;
    lastRestore: string | null;
    nextBackup: string | null;
  };
  schedule: Schedule;
  history: BackupEntry[];
}

/** Starts a long operation with a progress dialog. */
export type RunOperation = (
  title: string,
  work: (onProgress: (p: { label: string; done: number; total: number }) => void) => Promise<React.ReactNode>
) => Promise<void>;
