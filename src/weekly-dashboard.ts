import { WebClient } from '@slack/web-api';
import { MongoClient, ServerApiVersion } from 'mongodb';
import { implementDiscordMessageSender } from './infrastructures/implementDiscordMessageSender';
import { implementDiscordWeeklyPresenter } from './infrastructures/implementDiscordWeeklyPresenter';
import { implementGithubOctokitRepository } from './infrastructures/implementGithubOctokitRepository';
import { implementMemberWaffleDotComRepository } from './infrastructures/implementMemberWaffleDotComRepository';
import { implementMongoAtlasWaffleRepository } from './infrastructures/implementMongoAtlasWaffleRepository';
import { implementSlackWeeklyPresenter } from './infrastructures/implementSlackWeeklyPresenter';
import type { WeeklyPresenter } from './ports/WeeklyPresenter';
import { getWeeklyWaffleStudioDashboardUsecase } from './usecases/WeeklyWaffleStudioDashboardUsecase';

const slackAuthToken = process.env.SLACK_AUTH_TOKEN;
const githubAccessToken = process.env.GHP_ACCESS_TOKEN;
const slackWeeklyChannelId = process.env.SLACK_WEEKLY_CHANNEL_ID;
const githubOrganization = process.env.GITHUB_ORGANIZATION;
const mongoDBUri = process.env.MONGODB_URI;
const provider = process.env.WEEKLY_PROVIDER ?? 'slack';
const discordBotToken = process.env.DISCORD_BOT_TOKEN;
const discordWeeklyChannelId = process.env.DISCORD_WEEKLY_CHANNEL_ID;

if (provider !== 'slack' && provider !== 'discord') throw new Error('Invalid weekly provider');
if (provider === 'slack' && !slackAuthToken) throw new Error('Missing Slack Auth Token');
if (githubAccessToken === undefined) throw new Error('Missing Github Access Token');
if (provider === 'slack' && !slackWeeklyChannelId)
  throw new Error('Missing Slack Weekly Channel ID');
if (provider === 'discord' && (!discordBotToken || !discordWeeklyChannelId))
  throw new Error('Missing Discord weekly configuration');
if (githubOrganization === undefined) throw new Error('Missing Github Organization');
if (mongoDBUri === undefined) throw new Error('Missing MongoDB URI');

const mongoClient = new MongoClient(mongoDBUri, { serverApi: ServerApiVersion.v1 });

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

await mongoClient.connect();

process.on('exit', () => {
  mongoClient.close();
});

/**
██████╗ ███████╗██████╗ ███████╗███╗   ██╗██████╗ ███████╗███╗   ██╗ ██████╗██╗███████╗███████╗
██╔══██╗██╔════╝██╔══██╗██╔════╝████╗  ██║██╔══██╗██╔════╝████╗  ██║██╔════╝██║██╔════╝██╔════╝
██║  ██║█████╗  ██████╔╝█████╗  ██╔██╗ ██║██║  ██║█████╗  ██╔██╗ ██║██║     ██║█████╗  ███████╗
██║  ██║██╔══╝  ██╔═══╝ ██╔══╝  ██║╚██╗██║██║  ██║██╔══╝  ██║╚██╗██║██║     ██║██╔══╝  ╚════██║
██████╔╝███████╗██║     ███████╗██║ ╚████║██████╔╝███████╗██║ ╚████║╚██████╗██║███████╗███████║
╚═════╝ ╚══════╝╚═╝     ╚══════╝╚═╝  ╚═══╝╚═════╝ ╚══════╝╚═╝  ╚═══╝ ╚═════╝╚═╝╚══════╝╚══════╝
 */

const usecase = getWeeklyWaffleStudioDashboardUsecase({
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

await usecase.sendWeeklyDashboard(githubOrganization).catch((error: unknown) => {
  console.error(error);
  throw error;
});

process.exit(0);
