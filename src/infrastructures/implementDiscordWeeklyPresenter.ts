import type { ChannelMessageSender } from '../ports/ChannelMessageSender';
import type { WeeklyPresenter, WeeklySummary } from '../ports/WeeklyPresenter';

const rank = ['🥇', '🥈', '🥉'];

export const formatDiscordWeeklySummary = (summary: WeeklySummary): string => {
  const users =
    summary.topUsers
      .map(({ discordUserId, githubUsername, score, pullRequestCount, commentCount }, index) => {
        const author = discordUserId ? `<@${discordUserId}>` : `@${githubUsername}`;
        return `${rank[index]} ${author} · **${score}p** (${pullRequestCount} PR, ${commentCount} comments)`;
      })
      .join('\n') || '-';
  const repositories =
    summary.topRepositories
      .map(
        ({ name, webUrl, score, pullRequestCount, commentCount }, index) =>
          `${rank[index]} [${name}](<${webUrl}>) · **${score}p** (${pullRequestCount} PR, ${commentCount} comments)`,
      )
      .join('\n') || '-';
  const waffles =
    summary.topWaffles
      .map(
        ({ userId, gives, takes }, index) =>
          `${rank[index]} <@${userId}> · **${gives} given, ${takes} received**`,
      )
      .join('\n') || '-';
  return `🎉 **지난 주 통계**\n\n**Contributors**\n${users}\n\n**Top Repositories**\n${repositories}\n\n**Top Waffles 🧇**\n${waffles}`;
};

export const implementDiscordWeeklyPresenter = ({
  sender,
  channelId,
}: {
  sender: ChannelMessageSender;
  channelId: string;
}): WeeklyPresenter => ({
  send: async (summary) => {
    const text = formatDiscordWeeklySummary(summary);
    if (text.length > 2000) throw new Error('Weekly summary exceeds Discord message limit');
    await sender.sendMessage({ channelId, text });
  },
});
