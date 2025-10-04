import { createTool } from "@mastra/core/tools";
import { z } from "zod";

export const telegramReplyTool = createTool({
  id: "telegram-reply-tool",
  description: "Send a reply message to Telegram",
  inputSchema: z.object({
    chatId: z.number().describe("The Telegram chat ID to send the message to"),
    message: z.string().describe("The message text to send"),
    replyToMessageId: z.number().optional().describe("Message ID to reply to (for threading)"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    messageId: z.number().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('📱 [Telegram Reply Tool] Sending message', { chatId: context.chatId });

    try {
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      
      if (!botToken) {
        logger?.error('❌ [Telegram Reply Tool] Bot token not configured');
        return {
          success: false,
        };
      }

      const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
      const payload: any = {
        chat_id: context.chatId,
        text: context.message,
        parse_mode: "Markdown",
      };
      
      if (context.replyToMessageId) {
        payload.reply_to_message_id = context.replyToMessageId;
      }

      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        logger?.error('❌ [Telegram Reply Tool] Failed to send message', { error: data });
        return {
          success: false,
        };
      }

      logger?.info('✅ [Telegram Reply Tool] Message sent successfully', { messageId: data.result.message_id });
      return {
        success: true,
        messageId: data.result.message_id,
      };
    } catch (error: any) {
      logger?.error('❌ [Telegram Reply Tool] Error', { error: error.message });
      return {
        success: false,
      };
    }
  },
});
