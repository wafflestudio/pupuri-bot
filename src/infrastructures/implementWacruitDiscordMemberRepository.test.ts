import { expect, mock, spyOn, test } from 'bun:test';
import { implementWacruitDiscordMemberRepository } from './implementWacruitDiscordMemberRepository';

test('reads unambiguous GitHub-to-Discord mappings from Wacruit', async () => {
  const request = mock(async () =>
    Response.json({
      items: [
        { discord_id: '123456789012345678', github_username: ' @Mapped-User ' },
        { discord_id: '123456789012345678', github_username: 'mapped-user' },
        { discord_id: '123456789012345679', github_username: null },
        { discord_id: 'invalid-id', github_username: 'invalid-id' },
        { discord_id: '123456789012345680', github_username: 'conflict' },
        { discord_id: '123456789012345681', github_username: 'CONFLICT' },
      ],
    }),
  );
  const repository = implementWacruitDiscordMemberRepository({
    botToken: 'test-credential',
    request,
  });

  expect(await repository.getDiscordIdsByGitHubUsername()).toEqual(
    new Map([['mapped-user', '123456789012345678']]),
  );
  expect(request).toHaveBeenCalledWith(
    'https://www.wafflestudio.com/api/v3/members/discord',
    expect.objectContaining({
      headers: { Authorization: 'Bearer test-credential' },
      redirect: 'error',
    }),
  );
});

test('returns no mappings when Wacruit rejects the request', async () => {
  const log = spyOn(console, 'error').mockImplementation(() => {});
  try {
    const repository = implementWacruitDiscordMemberRepository({
      botToken: 'test-credential',
      request: async () => new Response(null, { status: 403 }),
    });
    expect((await repository.getDiscordIdsByGitHubUsername()).size).toBe(0);
  } finally {
    log.mockRestore();
  }
});
