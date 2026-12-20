export type HeywaffleDashboardUsecase = {
  getGraphData: () => Promise<{
    vertexes: { id: string; count: number; title: string }[];
    edges: { from: string; to: string; count: number }[];
  }>;
};

export const getHeywaffleDashboardUsecase = ({
  waffleRepository,
  memberRepository,
  getDiscordDisplayName,
}: {
  waffleRepository: {
    summarizeAllLogs: () => Promise<{
      vertexes: { user: string; given: number; taken: number }[];
      edges: { from: string; to: string; count: number }[];
    }>;
  };
  memberRepository?: {
    getAllMembers: () => Promise<{ members: { slackUserId: string; name: string }[] }>;
  };
  getDiscordDisplayName?: (userId: string) => Promise<string | undefined>;
}): HeywaffleDashboardUsecase => {
  return {
    getGraphData: async () => {
      const { vertexes: summaries, edges } = await waffleRepository.summarizeAllLogs();
      const { members } = (await memberRepository?.getAllMembers()) ?? { members: [] };
      const memberNames = new Map(members.map((member) => [member.slackUserId, member.name]));

      const vertexes = await Promise.all(
        summaries.map(async ({ user, given, taken }) => {
          const name = getDiscordDisplayName
            ? await getDiscordDisplayName(user)
            : memberNames.get(user);
          const count = given + taken;
          return { count, id: user, title: `${name ?? '-'} (${count})` };
        }),
      );

      return { edges, vertexes };
    },
  };
};
