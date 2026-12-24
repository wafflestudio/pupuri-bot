import { z } from 'zod';
import { logError } from '../utils/logError';

const membersEndpoint = 'https://www.wafflestudio.com/api/v3/members/discord';
const membersResponse = z.object({
  items: z.array(
    z.object({
      discord_id: z.string(),
      github_username: z.string().nullish(),
    }),
  ),
});

export const implementWacruitDiscordMemberRepository = ({
  botToken,
  request = fetch,
}: {
  botToken: string;
  request?: (url: string, init: RequestInit) => Promise<Response>;
}) => ({
  getDiscordIdsByGitHubUsername: async (): Promise<ReadonlyMap<string, string>> => {
    const discordIds = new Map<string, string>();
    try {
      const response = await request(membersEndpoint, {
        headers: { Authorization: `Bearer ${botToken}` },
        redirect: 'error',
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) throw new Error(`Wacruit member API returned HTTP ${response.status}`);
      const { items } = membersResponse.parse(await response.json());

      const conflictingNames = new Set<string>();
      for (const { discord_id, github_username } of items) {
        const username = github_username?.trim().replace(/^@/, '').toLowerCase();
        if (!username || !/^[1-9]\d{16,19}$/.test(discord_id)) continue;

        const existing = discordIds.get(username);
        if (existing && existing !== discord_id) conflictingNames.add(username);
        discordIds.set(username, discord_id);
      }
      for (const name of conflictingNames) discordIds.delete(name);
    } catch (error) {
      logError('Wacruit Discord member lookup failed', error);
    }
    return discordIds;
  },
});
