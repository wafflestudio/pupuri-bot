import type { MongoClient } from 'mongodb';
import { z } from 'zod';
import type { Log } from '../entities/Waffle';
import type { WaffleRepository } from '../ports/WaffleRepository';

export const implementMongoAtlasWaffleRepository = ({
  mongoClient,
}: {
  mongoClient: Pick<MongoClient, 'db'>;
}): WaffleRepository => {
  const getCollection = () => mongoClient.db('waffle').collection('logs');
  let uniqueIndexReady: Promise<string> | undefined;
  return {
    insert: async (records) => {
      await getCollection().insertMany(records);
    },
    insertUnique: async (record) => {
      const collection = getCollection();
      uniqueIndexReady ??= collection.createIndex(
        { sourceId: 1 },
        { partialFilterExpression: { sourceId: { $exists: true } }, unique: true },
      );
      await uniqueIndexReady;
      try {
        await collection.insertOne(record);
        return true;
      } catch (error) {
        if (error !== null && typeof error === 'object' && 'code' in error && error.code === 11000)
          return false;
        throw error;
      }
    },
    listLogs: async (args) => {
      const { from, to } = args;
      const platform = 'platform' in args ? args.platform : undefined;
      const filter = {
        date: { $gte: from, $lt: to },
        ...(platform === 'discord'
          ? { platform: 'discord' }
          : platform === 'slack'
            ? { $or: [{ platform: 'slack' }, { platform: { $exists: false } }] }
            : {}),
      };
      const logs = await getCollection().find(filter).toArray();
      const logSchema = z.object({
        count: z.number(),
        date: z.date(),
        from: z.string(),
        href: z.string().nullable(),
        platform: z.enum(['discord', 'slack']).optional(),
        sourceId: z.string().optional(),
        to: z.string(),
      });
      return {
        logs: logs.map((log) => logSchema.parse(log) as Log),
      };
    },
    summarizeAllLogs: async () => {
      const summary = await getCollection()
        .aggregate<{
          vertexes: { user: string; given: number; taken: number }[];
          edges: { from: string; to: string; count: number }[];
        }>([
          {
            $facet: {
              edges: [
                {
                  $project: {
                    count: 1,
                    from: { $cond: [{ $lte: ['$from', '$to'] }, '$from', '$to'] },
                    to: { $cond: [{ $lte: ['$from', '$to'] }, '$to', '$from'] },
                  },
                },
                {
                  $group: {
                    _id: { from: '$from', to: '$to' },
                    count: { $sum: '$count' },
                  },
                },
                { $project: { _id: 0, count: 1, from: '$_id.from', to: '$_id.to' } },
              ],
              vertexes: [
                {
                  $project: {
                    users: [
                      { given: '$count', taken: { $literal: 0 }, user: '$from' },
                      { given: { $literal: 0 }, taken: '$count', user: '$to' },
                    ],
                  },
                },
                { $unwind: '$users' },
                {
                  $group: {
                    _id: '$users.user',
                    given: { $sum: '$users.given' },
                    taken: { $sum: '$users.taken' },
                  },
                },
                { $project: { _id: 0, given: 1, taken: 1, user: '$_id' } },
              ],
            },
          },
        ])
        .next();

      return summary ?? { edges: [], vertexes: [] };
    },
  };
};
