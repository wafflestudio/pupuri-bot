import type { Log } from '../entities/Waffle';

export type WaffleRepository = {
  insert: (records: Log[]) => Promise<void>;
  insertUnique: (record: Log & { sourceId: string }) => Promise<boolean>;
  listLogs: (query: {
    from: Date;
    to: Date;
    platform?: 'discord' | 'slack';
  }) => Promise<{ logs: Log[] }>;
  summarizeAllLogs: () => Promise<{
    vertexes: { user: string; given: number; taken: number }[];
    edges: { from: string; to: string; count: number }[];
  }>;
};
