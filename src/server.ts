import { WebClient } from '@slack/web-api';
import { z } from 'zod';
import { createMongoClient } from './infrastructures/createMongoClient';
import { implementDiscordDisplayNameLookup } from './infrastructures/implementDiscordDisplayNameLookup';
import { implementDiscordMessageSender } from './infrastructures/implementDiscordMessageSender';
import { implementMongoAtlasWaffleRepository } from './infrastructures/implementMongoAtlasWaffleRepository';
import { startDiscordBot } from './infrastructures/startDiscordBot';
import { handle } from './main';
import { getGiveWaffleUsecase } from './usecases/GiveWaffleUsecase';
import { logError } from './utils/logError';

const PORT = 3000;

const slackAuthToken = process.env.SLACK_AUTH_TOKEN;
const slackBotToken = process.env.SLACK_BOT_TOKEN;
const slackWatcherChannelId = process.env.SLACK_WATCHER_CHANNEL_ID;
const deployWatcherChannelId = process.env.DEPLOY_WATCHER_CHANNEL_ID;
const slackEnabled = process.env.SLACK_ENABLED !== 'false';
const discordEnabled = process.env.DISCORD_ENABLED === 'true';
const discordBotToken = process.env.DISCORD_BOT_TOKEN;
const discordApplicationId = process.env.DISCORD_APPLICATION_ID;
const discordGuildId = process.env.DISCORD_GUILD_ID;
const discordDeployChannelId = process.env.DISCORD_DEPLOY_CHANNEL_ID;
const githubWebhookSecret = process.env.GITHUB_WEBHOOK_SECRET;
const NODE_ENV = z.enum(['production', 'development', 'test']).parse(process.env.NODE_ENV);

if (slackEnabled && !slackAuthToken) throw new Error('Missing Slack Auth Token');
if (slackEnabled && !slackBotToken) throw new Error('Missing Slack Bot Token');
if (slackEnabled && !slackWatcherChannelId) throw new Error('Missing Slack Watcher Channel ID');
if (slackEnabled && !deployWatcherChannelId) throw new Error('Missing Deploy Watcher Channel ID');
if (
  discordEnabled &&
  (!discordBotToken || !discordApplicationId || !discordGuildId || !discordDeployChannelId)
)
  throw new Error('Missing Discord bot configuration');
if (discordEnabled && !githubWebhookSecret) throw new Error('Missing GitHub webhook secret');

const mongoClient = createMongoClient();
let getDiscordDisplayName: ReturnType<typeof implementDiscordDisplayNameLookup> | undefined;

try {
  await mongoClient.connect();

  if (discordEnabled && discordBotToken && discordApplicationId && discordGuildId) {
    const waffleRepository = implementMongoAtlasWaffleRepository({ mongoClient });
    const discordClient = await startDiscordBot({
      applicationId: discordApplicationId,
      give: getGiveWaffleUsecase({ waffleRepository }).give,
      guildId: discordGuildId,
      token: discordBotToken,
    });
    getDiscordDisplayName = implementDiscordDisplayNameLookup({
      guildId: discordGuildId,
      rest: discordClient.rest,
    });
  }
} catch (error) {
  logError('Pupuri startup failed', error);
  await mongoClient.close();
  process.exit(1);
}

process.on('exit', () => {
  mongoClient.close();
});

const dependencies = {
  discordSender:
    discordEnabled && discordBotToken ? implementDiscordMessageSender(discordBotToken) : undefined,
  getDiscordDisplayName,
  mongoClient,
  slackClient: new WebClient(slackAuthToken ?? '').chat,
  wadotClient: {
    listUsers: () =>
      fetch('https://wadot-api.wafflestudio.com/api/v1/users').then(
        (res) =>
          res.json() as Promise<{ github_id: string; slack_id: string; first_name: string }[]>,
      ),
  },
};

Bun.serve({
  fetch(req) {
    return handle(
      dependencies,
      {
        deployWatcherChannelId: deployWatcherChannelId ?? '',
        discordDeployChannelId,
        githubWebhookSecret,
        NODE_ENV,
        notificationProvider: discordEnabled ? 'discord' : 'slack',
        slackBotToken: slackBotToken ?? '',
        slackEnabled,
        slackWatcherChannelId: slackWatcherChannelId ?? '',
      },
      req,
    );
  },
  port: PORT,
});

console.info(`Listening on port ${PORT}`);
