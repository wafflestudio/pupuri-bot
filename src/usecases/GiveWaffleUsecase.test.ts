import { describe, expect, test } from 'bun:test';
import type { Log } from '../entities/Waffle';
import { getGiveWaffleUsecase } from './GiveWaffleUsecase';

const at = new Date('2026-12-17T10:00:00.000Z');

const setup = () => {
  const logs: Log[] = [];
  const waffleRepository = {
    insertUnique: async (log: Log & { sourceId: string }) => {
      if (logs.some((existing) => existing.sourceId === log.sourceId)) return false;
      logs.push(log);
      return true;
    },
    listLogs: async ({ from, to, platform }: { from: Date; to: Date; platform?: string }) => ({
      logs: logs.filter((log) => log.date >= from && log.date < to && log.platform === platform),
    }),
  };
  const give = getGiveWaffleUsecase({ now: () => at, waffleRepository }).give;
  const request = (count: number, sourceId: string, to = 'receiver') => ({
    count,
    from: 'giver',
    href: 'https://discord.com/channels/1/2/3',
    sourceId,
    to,
  });
  return { give, logs, request };
};

describe('Discord waffle giving', () => {
  test('shares a daily five-waffle quota across commands and reactions', async () => {
    const { give, logs, request } = setup();
    expect(await give(request(3, 'command:1'))).toEqual({ remaining: 2, status: 'given' });
    expect(await give(request(2, 'reaction:1'))).toEqual({ remaining: 0, status: 'given' });
    expect(await give(request(1, 'command:2'))).toEqual({ remaining: 0, status: 'limit' });
    expect(logs).toHaveLength(2);
  });

  test('does not count a retried or re-added reaction twice', async () => {
    const { give, logs, request } = setup();
    expect(await give(request(1, 'reaction:1'))).toEqual({ remaining: 4, status: 'given' });
    expect(await give(request(1, 'reaction:1'))).toEqual({ remaining: 4, status: 'duplicate' });
    expect(logs).toHaveLength(1);
  });

  test('serializes simultaneous awards from the same giver', async () => {
    const { give, logs, request } = setup();
    const results = await Promise.all([
      give(request(3, 'command:1')),
      give(request(3, 'command:2')),
    ]);
    expect(results.map((result) => result.status)).toEqual(['given', 'limit']);
    expect(logs).toHaveLength(1);
  });

  test('rejects self-awards', async () => {
    const { give, logs, request } = setup();
    expect((await give(request(1, 'command:1', 'giver'))).status).toBe('self');
    expect(logs).toHaveLength(0);
  });
});
