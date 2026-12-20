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
  const waffleCount = data.edges.reduce((sum, edge) => sum + edge.count, 0);
  const graphData = JSON.stringify({
    links: data.edges.map(({ count, from, to }) => ({ count, source: from, target: to })),
    nodes: data.vertexes,
  }).replaceAll('<', '\\u003c');

  return `
<!DOCTYPE html>
<html lang="ko">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>와플 관계도</title>
    <script src="https://cdn.jsdelivr.net/npm/3d-force-graph@1.81.2"></script>
    <style>
      :root {
        color-scheme: dark;
        background: #091322;
        color: #edf3fa;
        font: 14px/1.5 system-ui, sans-serif;
      }
      body { margin: 0; }
      #graph { position: fixed; inset: 0; }
      .heading {
        position: fixed;
        top: clamp(16px, 4vw, 44px);
        left: clamp(16px, 4vw, 48px);
        pointer-events: none;
      }
      h1 { margin: 0; font-size: clamp(22px, 4vw, 34px); letter-spacing: -.045em; }
      .heading p { margin: 4px 0 0; color: #a9bdcf; }
      #orbit-toggle {
        position: fixed;
        right: clamp(16px, 4vw, 40px);
        bottom: clamp(16px, 4vw, 40px);
        min-height: 44px;
        border: 1px solid #405871;
        border-radius: 999px;
        padding: 8px 16px;
        background: #152439;
        color: inherit;
        font: inherit;
        cursor: pointer;
      }
      #orbit-toggle::before {
        display: inline-block;
        width: 8px;
        height: 8px;
        margin-right: 8px;
        border-radius: 50%;
        background: #8296ac;
        content: "";
      }
      #orbit-toggle[aria-pressed="true"]::before { background: #ffc079; }
      #orbit-toggle:focus-visible { outline: 2px solid #a8e8ef; outline-offset: 4px; }
      #graph-status { position: fixed; inset: 46% 16px auto; text-align: center; color: #a9bdcf; }
      .graph-label {
        border: 1px solid #405871;
        border-radius: 8px;
        padding: 6px 10px;
        background: #152439;
        color: #edf3fa;
        font: 13px/1.4 system-ui, sans-serif;
      }
    </style>
  </head>
  <body>
    <main id="graph" aria-label="3D 와플 관계 그래프"></main>
    <header class="heading">
      <h1>와플 관계도</h1>
      <p>${data.vertexes.length}명 · 와플 ${waffleCount}개</p>
    </header>
    <p id="graph-status" role="status"${data.vertexes.length ? ' hidden' : ''}>아직 와플 기록이 없어요.</p>
    <button id="orbit-toggle" type="button" aria-pressed="false" hidden>자동 회전</button>
    <script>
      const gData = ${graphData};
      if (gData.nodes.length) {
        const container = document.getElementById('graph');
        const toggle = document.getElementById('orbit-toggle');
        const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
        const topCount = gData.nodes.reduce((max, node) => Math.max(max, node.count), 1);

        try {
          const graph = new ForceGraph3D(container, { controlType: 'orbit' })
            .backgroundColor('#091322')
            .showNavInfo(false)
            .nodeRelSize(5.5)
            .nodeResolution(28)
            .nodeOpacity(1)
            .nodeColor(node => node.count === topCount && topCount > 1 ? '#ffc079' : '#8fdcdf')
            .nodeVal(node => 1.5 + Math.log2(1 + node.count))
            .nodeLabel(node => {
              const label = document.createElement('div');
              label.className = 'graph-label';
              label.textContent = node.title;
              return label;
            })
            .linkWidth(link => 1.05 + Math.log2(1 + link.count) * .55)
            .linkResolution(10)
            .linkOpacity(1)
            .linkColor(() => '#819eb4')
            .warmupTicks(reducedMotion ? 40 : 8)
            .cooldownTicks(reducedMotion ? 0 : 145);

          const [ambient, keyLight] = graph.lights();
          ambient.intensity = 1.9;
          keyLight.color.set('#fff0d9');
          keyLight.intensity = 2.7;
          keyLight.position.set(-60, 90, 100);
          const rimLight = keyLight.clone();
          rimLight.color.set('#8fb9ff');
          rimLight.intensity = 1.35;
          rimLight.position.set(80, -25, -100);
          graph.lights([ambient, keyLight, rimLight]);

          graph.d3Force('charge').strength(-70);
          graph.d3Force('link').distance(link => Math.max(30, 52 - 6 * Math.log2(1 + link.count)));

          const distance = 95 + 22 * Math.cbrt(gData.nodes.length);
          graph.cameraPosition({ x: distance * .32, y: distance * .26, z: distance }, { x: 0, y: 0, z: 0 });

          const controls = graph.controls();
          controls.autoRotateSpeed = .45;
          let orbitEnabled = !reducedMotion;
          let hoveringNode = false;
          const updateOrbit = () => {
            controls.autoRotate = orbitEnabled && !hoveringNode;
            toggle.setAttribute('aria-pressed', String(orbitEnabled));
          };
          toggle.addEventListener('click', () => {
            orbitEnabled = !orbitEnabled;
            updateOrbit();
          });
          graph.onNodeHover(node => {
            hoveringNode = Boolean(node);
            updateOrbit();
          });

          let fitted = false;
          graph.onEngineStop(() => {
            if (fitted) return;
            fitted = true;
            const padding = Math.min(container.clientWidth, container.clientHeight) * .14;
            graph.zoomToFit(reducedMotion ? 0 : 650, padding);
          });
          graph.graphData(gData);
          new ResizeObserver(([{ contentRect }]) => {
            graph.width(contentRect.width).height(contentRect.height);
          }).observe(container);
          updateOrbit();
          toggle.hidden = false;
        } catch {
          const status = document.getElementById('graph-status');
          status.textContent = '이 브라우저에서 3D 그래프를 표시할 수 없어요.';
          status.hidden = false;
        }
      }
    </script>
    </body>
</html>
  `;
};
