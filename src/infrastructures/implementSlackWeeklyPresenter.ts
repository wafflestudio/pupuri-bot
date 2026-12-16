import type { AnyBlock, WebClient } from '@slack/web-api';
import { Emoji } from '../entities/Slack';
import type { WeeklyPresenter } from '../ports/WeeklyPresenter';

const rank = [Emoji.first_place_medal, Emoji.second_place_medal, Emoji.third_place_medal];
const field = (text: string) => ({ text, type: 'mrkdwn' as const });
const fields = (items: ReturnType<typeof field>[]) => (items.length ? items : [field('-')]);

export const implementSlackWeeklyPresenter = ({
  slackClient,
  channelId,
}: {
  slackClient: Pick<WebClient['chat'], 'postMessage'>;
  channelId: string;
}): WeeklyPresenter => ({
  send: async ({ topUsers, topRepositories, topWaffles }) => {
    const blocks: AnyBlock[] = [
      {
        text: {
          emoji: true,
          text: `${Emoji.tada} 지난 주 통계 ${Emoji['blob-clap']}`,
          type: 'plain_text',
        },
        type: 'header',
      },
      { type: 'divider' },
      { text: field(`*Contributors* ${Emoji.blobgamer}`), type: 'section' },
      {
        fields: fields(
          topUsers.flatMap(
            ({ githubUsername, member, score, pullRequestCount, commentCount }, index) => [
              field(`${rank[index]} ${member ? `<@${member.slackUserId}>` : `@${githubUsername}`}`),
              field(`*${score}p* (${pullRequestCount} PR, ${commentCount} comments)`),
            ],
          ),
        ),
        type: 'section',
      },
      { type: 'divider' },
      { text: field(`*Top Repositories* ${Emoji.github}`), type: 'section' },
      {
        fields: fields(
          topRepositories.flatMap(
            ({ name, webUrl, score, pullRequestCount, commentCount }, index) => [
              field(`${rank[index]} <${webUrl}|*${name}*>`),
              field(`*${score}p* (${pullRequestCount} PR, ${commentCount} comments)`),
            ],
          ),
        ),
        type: 'section',
      },
      { type: 'divider' },
      { text: field(`*Top Waffles* ${Emoji.waffle}`), type: 'section' },
      {
        fields: fields(
          topWaffles.flatMap(({ userId, member, gives, takes }, index) => [
            field(`${rank[index]} ${member ? `<@${member.slackUserId}>` : `@${userId}`}`),
            field(`*${gives} given, ${takes} received*`),
          ]),
        ),
        type: 'section',
      },
    ];
    await slackClient.postMessage({
      blocks,
      channel: channelId,
      text: `${Emoji.tada} 지난 주 통계 ${Emoji['blob-clap']}`,
    });
  },
});
