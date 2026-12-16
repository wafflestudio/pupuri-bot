export type Log = {
  from: string;
  to: string;
  count: number;
  href: string | null;
  date: Date;
  platform?: 'discord' | 'slack';
  sourceId?: string;
};

export const getRemainingDailyWaffles = (logs: Log[], giverId: string): number =>
  Math.max(
    0,
    5 - logs.filter((log) => log.from === giverId).reduce((sum, log) => sum + log.count, 0),
  );
