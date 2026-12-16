export type ChannelMessageSender = {
  sendMessage: (_: {
    channelId: string;
    text: string;
    replyTo?: string;
  }) => Promise<{ id: string }>;
};
