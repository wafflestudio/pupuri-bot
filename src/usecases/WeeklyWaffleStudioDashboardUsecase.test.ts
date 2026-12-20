import { expect, mock, test } from 'bun:test';
import { formatDiscordWeeklySummary } from '../infrastructures/implementDiscordWeeklyPresenter';
import type { WeeklySummary } from '../ports/WeeklyPresenter';
import { getWeeklyWaffleStudioDashboardUsecase } from './WeeklyWaffleStudioDashboardUsecase';

test('Discord weekly report uses GitHub names and Discord IDs without looking up WADOT members', async () => {
  const listLogs = mock(async (_: { from: Date; to: Date; platform: 'slack' | 'discord' }) => ({
    logs: [
      {
        count: 2,
        date: new Date(),
        from: '123',
        href: null,
        platform: 'discord' as const,
        to: '456',
      },
    ],
  }));
  const getAllMembers = mock(async () => {
    throw new Error('WADOT is unavailable');
  });
  const send = mock(async (_: WeeklySummary) => {});
  const usecase = getWeeklyWaffleStudioDashboardUsecase({
    githubApiRepository: {
      listOrganizationRepositories: async () => [
        { name: 'pupuri-bot', webUrl: 'https://github.com/wafflestudio/pupuri-bot' },
      ],
      listRepositoryComments: async () => [],
      listRepositoryPullRequests: async () => [
        { assigneeGithubUsername: 'github-contributor', mergedAt: new Date() },
      ],
    },
    memberRepository: { getAllMembers },
    platform: 'discord',
    presenter: { send },
    waffleRepository: { listLogs },
  });
  await usecase.sendWeeklyDashboard('wafflestudio');
  expect(getAllMembers).not.toHaveBeenCalled();
  expect(listLogs.mock.calls[0]?.[0]).toMatchObject({ platform: 'discord' });
  const summary = send.mock.calls[0]?.[0];
  expect(summary?.topWaffles).toEqual([
    { gives: 2, member: undefined, takes: 0, userId: '123' },
    { gives: 0, member: undefined, takes: 2, userId: '456' },
  ]);
  if (!summary) throw new Error('Missing weekly summary');
  const message = formatDiscordWeeklySummary(summary);
  expect(message).toContain('@github-contributor');
  expect(message).toContain('<@123>');
  expect(message).toContain('<@456>');
});
