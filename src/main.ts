import { createHmac, timingSafeEqual } from 'node:crypto';
import type { SlackEvent, WebClient } from '@slack/web-api';
import type { MongoClient } from 'mongodb';
import { getHeywaffleUsecase } from './infrastructures/handleSlackWaffleMessage';
import { implementGitHubDeployWebhookController } from './infrastructures/implementGitHubDeployWebhookController';
import { implementMemberWaffleDotComRepository } from './infrastructures/implementMemberWaffleDotComRepository';
import { implementMongoAtlasWaffleRepository } from './infrastructures/implementMongoAtlasWaffleRepository';
import { implementSlackPresenter } from './infrastructures/implementSlackPresenter';
import type { ChannelMessageSender } from './ports/ChannelMessageSender';
import { getDeployWatcherUsecase } from './usecases/DeployWatcherUsecase';
import { getDiscordDeployUsecase } from './usecases/DiscordDeployUsecase';
import {
  getHeywaffleDashboardUsecase,
  type HeywaffleDashboardUsecase,
} from './usecases/HeywaffleDashboardUsecase';
import { getSlackWatcherUsecsae } from './usecases/SlackWatcherUsecase';
import { logError } from './utils/logError';

export const handle = async (
  dependencies: {
    slackClient: Pick<WebClient['chat'], 'postMessage' | 'getPermalink'>;
    mongoClient: Pick<MongoClient, 'db'>;
    wadotClient: {
      listUsers: () => Promise<{ github_id: string; slack_id: string; first_name: string }[]>;
    };
    discordSender?: ChannelMessageSender;
    getDiscordDisplayName?: (userId: string) => Promise<string | undefined>;
  },
  env: {
    slackBotToken: string;
    slackWatcherChannelId: string;
    deployWatcherChannelId: string;
    NODE_ENV: 'production' | 'development' | 'test' | undefined;
    slackEnabled?: boolean;
    notificationProvider?: 'slack' | 'discord';
    discordDeployChannelId?: string;
    githubWebhookSecret?: string;
  },
  request: Request,
): Promise<Response> => {
  const slackWatcherUsecase = getSlackWatcherUsecsae({
    messengerPresenter: implementSlackPresenter({
      channelId: env.slackWatcherChannelId,
      slackClient: dependencies.slackClient,
    }),
  });
  const heywaffleUsecase = getHeywaffleUsecase({
    messageRepository: {
      getPermalink: async ({ channel, ts }) =>
        dependencies.slackClient.getPermalink({ channel, message_ts: ts }).then((res) => {
          if (!res.permalink) throw new Error('Failed to get permalink');
          return { link: res.permalink };
        }),
      sendMessage: async ({ channel, text, blocks }) => {
        await dependencies.slackClient.postMessage({ blocks, channel, text });
      },
    },
    waffleRepository: implementMongoAtlasWaffleRepository(dependencies),
  });
  const memberRepository = implementMemberWaffleDotComRepository(dependencies);
  const heywaffleDashboardUsecase = getHeywaffleDashboardUsecase({
    getDiscordDisplayName:
      env.notificationProvider === 'discord' ? dependencies.getDiscordDisplayName : undefined,
    memberRepository: env.notificationProvider === 'discord' ? undefined : memberRepository,
    waffleRepository: implementMongoAtlasWaffleRepository(dependencies),
  });
  const slackDeployUsecase = getDeployWatcherUsecase({
    memberRepository,
    messengerPresenter: implementSlackPresenter({
      channelId: env.deployWatcherChannelId,
      slackClient: dependencies.slackClient,
    }),
  });
  const discordDeployUsecase =
    dependencies.discordSender && env.discordDeployChannelId
      ? getDiscordDeployUsecase({
          channelId: env.discordDeployChannelId,
          sender: dependencies.discordSender,
        })
      : undefined;
  const deployUsecase =
    env.notificationProvider === 'discord'
      ? {
          handleActionComplete: async (
            args: Parameters<typeof slackDeployUsecase.handleActionComplete>[0],
          ) => {
            if (!discordDeployUsecase)
              throw new Error('Discord deployment sender is not configured');
            await discordDeployUsecase.handleActionComplete(args);
          },
          handleActionStart: async (
            args: Parameters<typeof slackDeployUsecase.handleActionStart>[0],
          ) => {
            if (!discordDeployUsecase)
              throw new Error('Discord deployment sender is not configured');
            await discordDeployUsecase.handleActionStart(args);
          },
          handleCreateRelease: async () => {},
        }
      : slackDeployUsecase;
  const deployWebhookController = implementGitHubDeployWebhookController({
    deploymentService: deployUsecase,
  });

  try {
    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/health-check')
      return new Response('ok', { status: 200 });

    if (request.method === 'GET' && url.pathname === '/dashboard') {
      const data = await heywaffleDashboardUsecase.getGraphData();
      return new Response(html(data), {
        headers: { 'content-type': 'text/html;charset=utf-8' },
        status: 200,
      });
    }

    if (
      env.slackEnabled !== false &&
      request.method === 'POST' &&
      url.pathname === '/slack/action-endpoint'
    ) {
      const body = (await request.json()) as {
        token: unknown;
        type: string;
        challenge: string;
        event: SlackEvent;
      };

      if (body.token !== env.slackBotToken) return new Response(null, { status: 403 });

      if (body.type === 'url_verification') return new Response(body.challenge, { status: 200 });

      if (body.event.type === 'message') heywaffleUsecase.handleSlackMessage(body.event);
      if (
        body.event.type === 'channel_created' ||
        body.event.type === 'channel_archive' ||
        body.event.type === 'channel_unarchive' ||
        body.event.type === 'channel_rename'
      )
        slackWatcherUsecase.handleEvent(body.event);

      // 3초 안에 응답하지 않으면 웹훅이 다시 들어오므로 await 하지 않는다
      return new Response(null, { status: 204 });
    }

    if (request.method === 'POST' && url.pathname === '/github/webhook-endpoint') {
      const payload = await request.text();
      if (env.githubWebhookSecret) {
        const actual = Buffer.from(request.headers.get('x-hub-signature-256') ?? '');
        const expected = Buffer.from(
          `sha256=${createHmac('sha256', env.githubWebhookSecret).update(payload).digest('hex')}`,
        );
        if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
          return new Response(null, { status: 403 });
      }
      await deployWebhookController.handle(JSON.parse(payload));
      return new Response(null, { status: 200 });
    }

    return new Response(null, { status: 404 });
  } catch (error) {
    if (error instanceof Error && error.message === '400')
      return new Response(null, { status: 400 });

    if (env.NODE_ENV !== 'test') logError('Pupuri request failed', error);

    return new Response(null, { status: 500 });
  }
};

const html = (data: Awaited<ReturnType<HeywaffleDashboardUsecase['getGraphData']>>) => {
  const graphData = JSON.stringify({
    links: data.edges.map(({ count, from, to }) => ({ count, source: from, target: to })),
    nodes: data.vertexes,
  }).replaceAll('<', '\\u003c');

  return `
<!DOCTYPE html>
<html lang="ko">
  <head>
    <title>Waffle Dashboard</title>
    <script src="//cdn.jsdelivr.net/npm/3d-force-graph"></script>
  </head>
  <body style="margin: 0">
      <div id="graph"></div>

      <script>
        const gData = ${graphData};

        const Graph = ForceGraph3D()
          (document.getElementById('graph'))
          .nodeVal(node => node.count / 10) // use val for node size
          .nodeLabel(node => {
            const label = document.createElement('div');
            label.textContent = node.title;
            return label;
          })
          .linkWidth(link => link.count * 0.03) // use weight for link thickness
          .graphData(gData);
      </script>
    </body>
</html>
  `;
};
