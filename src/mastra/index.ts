import { Mastra } from "@mastra/core";
import { MastraError } from "@mastra/core/error";
import { PinoLogger } from "@mastra/loggers";
import { LogLevel, MastraLogger } from "@mastra/core/logger";
import pino from "pino";
import { MCPServer } from "@mastra/mcp";
import { NonRetriableError } from "inngest";
import { z } from "zod";
import { format } from "node:util";

import { sharedPostgresStorage } from "./storage";
import { inngest, inngestServe } from "./inngest";
import { executiveSecretaryAgent } from "./agents/executiveSecretaryAgent";
import { executiveSecretaryWorkflow } from "./workflows/executiveSecretaryWorkflow";
import { googleCalendarTool } from "./tools/googleCalendarTool";
import { gmailTool } from "./tools/gmailTool";
import { googleDriveTool } from "./tools/googleDriveTool";
import { googleDocsTool } from "./tools/googleDocsTool";
import { registerTelegramTrigger, type TriggerInfoTelegramOnNewMessage } from "../triggers/telegramTriggers";

class ProductionPinoLogger extends MastraLogger {
  protected logger: pino.Logger;

  constructor(
    options: {
      name?: string;
      level?: LogLevel;
    } = {},
  ) {
    super(options);

    this.logger = pino({
      name: options.name || "app",
      level: options.level || LogLevel.INFO,
      base: {},
      formatters: {
        level: (label: string, _number: number) => ({
          level: label,
        }),
      },
      timestamp: () => `,"time":"${new Date(Date.now()).toISOString()}"`,
    });
  }

  debug(message: string, args: Record<string, any> = {}): void {
    this.logger.debug(args, message);
  }

  info(message: string, args: Record<string, any> = {}): void {
    this.logger.info(args, message);
  }

  warn(message: string, args: Record<string, any> = {}): void {
    this.logger.warn(args, message);
  }

  error(message: string, args: Record<string, any> = {}): void {
    this.logger.error(args, message);
  }
}

export const mastra = new Mastra({
  storage: sharedPostgresStorage,
  agents: { executiveSecretaryAgent },
  workflows: { executiveSecretaryWorkflow },
  mcpServers: {
    allTools: new MCPServer({
      name: "allTools",
      version: "1.0.0",
      tools: {
        googleCalendarTool,
        gmailTool,
        googleDriveTool,
        googleDocsTool,
      },
    }),
  },
  bundler: {
    externals: [
      "@slack/web-api",
      "inngest",
      "inngest/hono",
      "hono",
      "hono/streaming",
    ],
    sourcemap: true,
  },
  server: {
    host: "0.0.0.0",
    port: 5000,
    middleware: [
      async (c, next) => {
        const mastra = c.get("mastra");
        const logger = mastra?.getLogger();
        logger?.debug("[Request]", { method: c.req.method, url: c.req.url });
        try {
          await next();
        } catch (error) {
          logger?.error("[Response]", {
            method: c.req.method,
            url: c.req.url,
            error,
          });
          if (error instanceof MastraError) {
            if (error.id === "AGENT_MEMORY_MISSING_RESOURCE_ID") {
              throw new NonRetriableError(error.message, { cause: error });
            }
          } else if (error instanceof z.ZodError) {
            throw new NonRetriableError(error.message, { cause: error });
          }

          throw error;
        }
      },
    ],
    apiRoutes: [
      {
        path: "/api/inngest",
        method: "ALL",
        createHandler: async ({ mastra }) => inngestServe({ mastra, inngest }),
      },
      ...registerTelegramTrigger({
        triggerType: "telegram/message",
        handler: async (mastra: Mastra, triggerInfo: TriggerInfoTelegramOnNewMessage) => {
          const logger = mastra.getLogger();
          logger?.info("📝 [Telegram Trigger] Received message", { triggerInfo });

          const chatId = triggerInfo.payload.message.chat.id;
          const messageId = triggerInfo.payload.message.message_id;
          const chatType = triggerInfo.payload.message.chat.type;
          const text = triggerInfo.payload.message.text || "";
          const messageEntities = triggerInfo.payload.message.entities || [];
          
          const isDirectMessage = chatType === "private";
          
          let isMention = false;
          if (!isDirectMessage) {
            const botToken = process.env.TELEGRAM_BOT_TOKEN;
            let usernameResolved = false;
            
            if (botToken) {
              try {
                const getMeResponse = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
                const getMeData = await getMeResponse.json();
                if (getMeData.ok) {
                  const botUsername = getMeData.result.username;
                  isMention = text.includes(`@${botUsername}`);
                  usernameResolved = true;
                  logger?.info("📝 [Telegram Trigger] Bot mention check", { botUsername, isMention });
                }
              } catch (error) {
                logger?.error("❌ [Telegram Trigger] Error checking bot username", { error: format(error) });
              }
            }
            
            if (!usernameResolved) {
              logger?.info("📝 [Telegram Trigger] Username not resolved, using mention entity fallback");
              const hasMentionEntity = messageEntities.some((entity: any) => entity.type === "mention");
              isMention = hasMentionEntity;
            }
          }
          
          const shouldRespond = isDirectMessage || isMention;
          
          if (!shouldRespond) {
            logger?.info("📝 [Telegram Trigger] Ignoring non-mention group message");
            return;
          }

          logger?.info("📝 [Telegram Trigger] Processing message", { 
            chatId, 
            messageId, 
            chatType,
            isDirectMessage,
            isMention,
          });

          const run = await mastra.getWorkflow("executiveSecretaryWorkflow").createRunAsync();
          await run.start({
            inputData: {
              message: triggerInfo.params.message,
              threadId: `telegram/${chatId}`,
              chatId: chatId,
              messageId: messageId,
            }
          });
        },
      }),
    ],
  },
  logger:
    process.env.NODE_ENV === "production"
      ? new ProductionPinoLogger({
          name: "Mastra",
          level: "info",
        })
      : new PinoLogger({
          name: "Mastra",
          level: "info",
        }),
});

if (Object.keys(mastra.getWorkflows()).length > 1) {
  throw new Error(
    "More than 1 workflows found. Currently, more than 1 workflows are not supported in the UI, since doing so will cause app state to be inconsistent.",
  );
}

if (Object.keys(mastra.getAgents()).length > 1) {
  throw new Error(
    "More than 1 agents found. Currently, more than 1 agents are not supported in the UI, since doing so will cause app state to be inconsistent.",
  );
}
