import { createStep, createWorkflow } from "../inngest";
import { z } from "zod";
import { executiveSecretaryAgent } from "../agents/executiveSecretaryAgent";

const useAgentStep = createStep({
  id: "use-agent",
  description: "Process message with executive secretary agent",
  inputSchema: z.object({
    message: z.string(),
    threadId: z.string(),
    chatId: z.number(),
    messageId: z.number().optional(),
  }),
  outputSchema: z.object({
    response: z.string(),
    chatId: z.number(),
    messageId: z.number().optional(),
  }),
  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🤖 [Use Agent Step] Starting agent execution', { 
      messagePreview: inputData.message.substring(0, 100),
      threadId: inputData.threadId,
    });

    const { text } = await executiveSecretaryAgent.generate(
      [{ role: "user", content: inputData.message }],
      {
        resourceId: "bot",
        threadId: inputData.threadId,
        maxSteps: 10,
      }
    );

    logger?.info('✅ [Use Agent Step] Agent execution completed', { 
      responsePreview: text.substring(0, 100),
    });

    return { 
      response: text,
      chatId: inputData.chatId,
      messageId: inputData.messageId,
    };
  },
});

const sendReplyStep = createStep({
  id: "send-reply",
  description: "Send reply to Telegram",
  inputSchema: z.object({
    response: z.string(),
    chatId: z.number(),
    messageId: z.number().optional(),
  }),
  outputSchema: z.object({
    sent: z.boolean(),
  }),
  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('📤 [Send Reply Step] Sending Telegram message', { 
      chatId: inputData.chatId,
      responseLength: inputData.response.length,
    });

    try {
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      
      if (!botToken) {
        logger?.error('❌ [Send Reply Step] TELEGRAM_BOT_TOKEN not found');
        return { sent: false };
      }

      const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
      const payload: any = {
        chat_id: inputData.chatId,
        text: inputData.response,
        parse_mode: "Markdown",
      };
      
      if (inputData.messageId) {
        payload.reply_to_message_id = inputData.messageId;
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
        logger?.error('❌ [Send Reply Step] Failed to send message', { error: data });
        return { sent: false };
      }

      logger?.info('✅ [Send Reply Step] Message sent successfully');
      return { sent: true };
    } catch (error: any) {
      logger?.error('❌ [Send Reply Step] Error sending message', { error: error.message });
      return { sent: false };
    }
  },
});

export const executiveSecretaryWorkflow = createWorkflow({
  id: "executive-secretary-workflow",
  description: "Executive secretary workflow for Telegram",
  inputSchema: z.object({
    message: z.string(),
    threadId: z.string(),
    chatId: z.number(),
    messageId: z.number().optional(),
  }),
  outputSchema: z.object({
    sent: z.boolean(),
  }),
})
  .then(useAgentStep as any)
  .then(sendReplyStep as any)
  .commit();
