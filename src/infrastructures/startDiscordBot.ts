import {
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
  Partials,
  REST,
  Routes,
  SlashCommandBuilder,
} from 'discord.js';
import type { getGiveWaffleUsecase } from '../usecases/GiveWaffleUsecase';
import { logError } from '../utils/logError';

type Give = ReturnType<typeof getGiveWaffleUsecase>['give'];

const command = new SlashCommandBuilder()
  .setName('waffle')
  .setDescription('다른 회원에게 와플을 줍니다 (하루 최대 5개)')
  .addUserOption((option) =>
    option.setName('member').setDescription('와플을 받을 회원').setRequired(true),
  )
  .addIntegerOption((option) =>
    option.setName('count').setDescription('줄 와플 수 (기본 1개)').setMinValue(1).setMaxValue(5),
  );

export const startDiscordBot = async ({
  token,
  applicationId,
  guildId,
  give,
}: {
  token: string;
  applicationId: string;
  guildId: string;
  give: Give;
}): Promise<Client> => {
  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessageReactions],
    partials: [Partials.Channel, Partials.Message, Partials.Reaction],
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'waffle') return;
    if (interaction.guildId !== guildId) return;
    try {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const recipient = interaction.options.getUser('member', true);
      if (recipient.bot) {
        await interaction.editReply('봇에게는 와플을 줄 수 없어요.');
        return;
      }
      const count = interaction.options.getInteger('count') ?? 1;
      const result = await give({
        count,
        from: interaction.user.id,
        href: `https://discord.com/channels/${guildId}/${interaction.channelId}`,
        sourceId: `command:${interaction.id}`,
        to: recipient.id,
      });
      await interaction.editReply(formatResult(result, recipient.id, count));
    } catch (error) {
      logError('Discord waffle command failed', error);
      if (interaction.deferred)
        await interaction.editReply('와플 처리에 실패했어요. 잠시 후 다시 시도해주세요.');
    }
  });

  client.on(Events.MessageReactionAdd, async (reaction, user) => {
    if (reaction.emoji.id !== null || reaction.emoji.name !== '🧇' || user.bot) return;
    try {
      const message = reaction.message.partial ? await reaction.message.fetch() : reaction.message;
      if (message.guildId !== guildId || !message.author || message.author.bot) return;
      const result = await give({
        count: 1,
        from: user.id,
        href: message.url,
        sourceId: `reaction:${guildId}:${message.channelId}:${message.id}:${user.id}`,
        to: message.author.id,
      });
      if (result.status === 'given') {
        await user
          .send(
            `🧇 <@${message.author.id}>님에게 와플 1개를 줬어요. 오늘 ${result.remaining}개 남았어요.\n${message.url}`,
          )
          .catch(() => {});
      }
    } catch (error) {
      logError('Discord waffle reaction failed', error);
    }
  });

  client.on(Events.Error, (error) => logError('Discord gateway error', error));
  await client.login(token);
  const rest = new REST({ version: '10' }).setToken(token);
  await rest.post(Routes.applicationGuildCommands(applicationId, guildId), {
    body: command.toJSON(),
  });
  return client;
};

const formatResult = (
  result: Awaited<ReturnType<Give>>,
  recipientId: string,
  count: number,
): string => {
  switch (result.status) {
    case 'given':
      return `🧇 <@${recipientId}>님에게 ${count}개를 줬어요. 오늘 ${result.remaining}개 남았어요.`;
    case 'duplicate':
      return '이미 처리한 와플이에요.';
    case 'self':
      return '자신에게는 와플을 줄 수 없어요.';
    case 'limit':
      return `오늘 줄 수 있는 와플은 ${result.remaining}개 남았어요.`;
    case 'invalid':
      return '와플 개수를 확인해주세요.';
  }
};
