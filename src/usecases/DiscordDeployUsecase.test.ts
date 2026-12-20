import { expect, mock, test } from 'bun:test';
import { getDiscordDeployUsecase } from './DiscordDeployUsecase';

test('announces a main-branch deploy without a release event', async () => {
  const sendMessage = mock(async (_: { channelId: string; text: string; replyTo?: string }) => ({
    id: 'message-1',
  }));
  const usecase = getDiscordDeployUsecase({ channelId: 'channel-1', sender: { sendMessage } });
  const run = {
    repository: 'pupuri-bot',
    tag: 'main',
    workflowId: 123,
    workflowName: 'Deploy',
    workflowUrl: 'https://github.com/wafflestudio/pupuri-bot/actions/runs/123',
  };
  await usecase.handleActionStart(run);
  await usecase.handleActionComplete({ ...run, conclusion: 'failure' });
  expect(sendMessage).toHaveBeenCalledTimes(2);
  expect(sendMessage.mock.calls[0]?.[0].text).toContain('배포 워크플로 시작');
  expect(sendMessage.mock.calls[1]?.[0].text).toContain('배포 워크플로 ❌ failure');
});
