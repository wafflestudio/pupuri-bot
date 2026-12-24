import { WebClient } from '@slack/web-api';
import { createMongoClient } from './infrastructures/createMongoClient';
import { implementDiscordMessageSender } from './infrastructures/implementDiscordMessageSender';
import { implementDiscordWeeklyPresenter } from './infrastructures/implementDiscordWeeklyPresenter';
import { implementGithubOctokitRepository } from './infrastructures/implementGithubOctokitRepository';
import { implementMemberWaffleDotComRepository } from './infrastructures/implementMemberWaffleDotComRepository';
import { implementMongoAtlasWaffleRepository } from './infrastructures/implementMongoAtlasWaffleRepository';
import { implementSlackWeeklyPresenter } from './infrastructures/implementSlackWeeklyPresenter';
import { implementWacruitDiscordMemberRepository } from './infrastructures/implementWacruitDiscordMemberRepository';
import type { WeeklyPresenter } from './ports/WeeklyPresenter';
import { getWeeklyWaffleStudioDashboardUsecase } from './usecases/WeeklyWaffleStudioDashboardUsecase';
import { logError } from './utils/logError';

const slackAuthToken = process.env.SLACK_AUTH_TOKEN;
const githubAccessToken = process.env.GHP_ACCESS_TOKEN;
const slackWeeklyChannelId = process.env.SLACK_WEEKLY_CHANNEL_ID;
const githubOrganization = process.env.GITHUB_ORGANIZATION;
const provider = process.env.WEEKLY_PROVIDER ?? 'slack';
const discordBotToken = process.env.DISCORD_BOT_TOKEN;
const discordWeeklyChannelId = process.env.DISCORD_WEEKLY_CHANNEL_ID;
const wacruitBotToken = process.env.WACRUIT_BOT_TOKEN;

if (provider !== 'slack' && provider !== 'discord') throw new Error('Invalid weekly provider');
if (!githubAccessToken) throw new Error('Missing GitHub Access Token');
if (!githubOrganization) throw new Error('Missing GitHub Organization');

const mongoClient = createMongoClient();

let presenter: WeeklyPresenter;
if (provider === 'discord') {
  if (!discordBotToken || !discordWeeklyChannelId)
    throw new Error('Missing Discord weekly configuration');
  presenter = implementDiscordWeeklyPresenter({
    channelId: discordWeeklyChannelId,
    sender: implementDiscordMessageSender(discordBotToken),
  });
} else {
  if (!slackAuthToken || !slackWeeklyChannelId)
    throw new Error('Missing Slack weekly configuration');
  presenter = implementSlackWeeklyPresenter({
    channelId: slackWeeklyChannelId,
    slackClient: new WebClient(slackAuthToken).chat,
  });
}

/**
██████╗ ███████╗██████╗ ███████╗███╗   ██╗██████╗ ███████╗███╗   ██╗ ██████╗██╗███████╗███████╗
██╔══██╗██╔════╝██╔══██╗██╔════╝████╗  ██║██╔══██╗██╔════╝████╗  ██║██╔════╝██║██╔════╝██╔════╝
██║  ██║█████╗  ██████╔╝█████╗  ██╔██╗ ██║██║  ██║█████╗  ██╔██╗ ██║██║     ██║█████╗  ███████╗
██║  ██║██╔══╝  ██╔═══╝ ██╔══╝  ██║╚██╗██║██║  ██║██╔══╝  ██║╚██╗██║██║     ██║██╔══╝  ╚════██║
██████╔╝███████╗██║     ███████╗██║ ╚████║██████╔╝███████╗██║ ╚████║╚██████╗██║███████╗███████║
╚═════╝ ╚══════╝╚═╝     ╚══════╝╚═╝  ╚═══╝╚═════╝ ╚══════╝╚═╝  ╚═══╝ ╚═════╝╚═╝╚══════╝╚══════╝
 */

const usecase = getWeeklyWaffleStudioDashboardUsecase({
  discordMemberRepository:
    provider === 'discord' && wacruitBotToken
      ? implementWacruitDiscordMemberRepository({ botToken: wacruitBotToken })
      : undefined,
  githubApiRepository: implementGithubOctokitRepository({
    githubAuthToken: githubAccessToken,
  }),
  memberRepository: implementMemberWaffleDotComRepository({
    wadotClient: {
      listUsers: () =>
        fetch('https://wadot-api.wafflestudio.com/api/v1/users').then(
          (res) =>
            res.json() as Promise<{ github_id: string; slack_id: string; first_name: string }[]>,
        ),
    },
  }),
  platform: provider,
  presenter,
  waffleRepository: implementMongoAtlasWaffleRepository({ mongoClient }),
});

try {
  await mongoClient.connect();
  await usecase.sendWeeklyDashboard(githubOrganization);
} catch (error) {
  logError('Weekly dashboard failed', error);
  process.exitCode = 1;
} finally {
  await mongoClient.close();
}
