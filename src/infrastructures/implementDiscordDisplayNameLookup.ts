import { type APIGuildMember, type REST, Routes } from 'discord.js';

const CACHE_DURATION_MS = 60_000;
const LOOKUP_TIMEOUT_MS = 3_000;

export const implementDiscordDisplayNameLookup = ({
  guildId,
  rest,
}: {
  guildId: string;
  rest: Pick<REST, 'get'>;
}) => {
  const cache = new Map<string, { expiresAt: number; name: Promise<string | undefined> }>();

  return (userId: string): Promise<string | undefined> => {
    const now = Date.now();
    const cached = cache.get(userId);
    if (cached && cached.expiresAt > now) return cached.name;

    const signal = AbortSignal.timeout(LOOKUP_TIMEOUT_MS);
    const lookup = rest
      .get(Routes.guildMember(guildId, userId), { signal })
      .then((response) => {
        const member = response as APIGuildMember;
        return member.nick ?? member.user?.global_name ?? member.user?.username;
      })
      .catch(() => undefined);
    // Bound the page's wait even if the REST client is waiting for a rate-limit reset.
    const timeout = new Promise<undefined>((resolve) => {
      signal.addEventListener('abort', () => resolve(undefined), { once: true });
    });
    const name = Promise.race([lookup, timeout]);

    cache.set(userId, { expiresAt: now + CACHE_DURATION_MS, name });
    return name;
  };
};
