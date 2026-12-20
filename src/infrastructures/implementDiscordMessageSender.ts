import { REST, Routes } from 'discord.js';
import type { ChannelMessageSender } from '../ports/ChannelMessageSender';

export const implementDiscordMessageSender = (token: string): ChannelMessageSender => {
  const rest = new REST({ version: '10' }).setToken(token);
  return {
    sendMessage: async ({ channelId, text, replyTo }) => {
      const response = (await rest.post(Routes.channelMessages(channelId), {
        body: {
          allowed_mentions: { parse: [] },
          content: text,
          ...(replyTo ? { message_reference: { message_id: replyTo } } : {}),
        },
      })) as { id: string };
      return { id: response.id };
    },
  };
};
