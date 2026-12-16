import { getRemainingDailyWaffles } from '../entities/Waffle';
import type { WaffleRepository } from '../ports/WaffleRepository';
import { getTodayStartAsKST } from '../utils/getTodayStartAsKST';

export type GiveWaffleResult =
  | { status: 'given'; remaining: number }
  | { status: 'duplicate' | 'self' | 'invalid' | 'limit'; remaining: number };

export const getGiveWaffleUsecase = ({
  waffleRepository,
  now = () => new Date(),
}: {
  waffleRepository: Pick<WaffleRepository, 'insertUnique' | 'listLogs'>;
  now?: () => Date;
}) => {
  // One Pupuri replica serializes awards from a giver; Mongo's sourceId index
  // rejects retried Gateway events after a restart.
  const pendingByGiver = new Map<string, Promise<void>>();
  return {
    give: async ({
      from,
      to,
      count,
      href,
      sourceId,
    }: {
      from: string;
      to: string;
      count: number;
      href: string;
      sourceId: string;
    }): Promise<GiveWaffleResult> => {
      const previous = pendingByGiver.get(from) ?? Promise.resolve();
      let release!: () => void;
      const current = new Promise<void>((resolve) => {
        release = resolve;
      });
      pendingByGiver.set(from, current);
      await previous;

      try {
        const at = now();
        const { logs } = await waffleRepository.listLogs({
          from: getTodayStartAsKST(at),
          platform: 'discord',
          to: new Date(at.getTime() + 1),
        });
        const remaining = getRemainingDailyWaffles(logs, from);
        if (!Number.isInteger(count) || count < 1 || count > 5 || !from || !to || !sourceId)
          return { remaining, status: 'invalid' };
        if (from === to) return { remaining, status: 'self' };
        if (count > remaining) return { remaining, status: 'limit' };

        const inserted = await waffleRepository.insertUnique({
          count,
          date: at,
          from,
          href,
          platform: 'discord',
          sourceId,
          to,
        });
        return inserted
          ? { remaining: remaining - count, status: 'given' }
          : { remaining, status: 'duplicate' };
      } finally {
        release();
        if (pendingByGiver.get(from) === current) pendingByGiver.delete(from);
      }
    },
  };
};
