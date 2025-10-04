import { createTool } from "@mastra/core/tools";
import { z } from "zod";

export const gmailTool = createTool({
  id: "gmail-tool",
  description: `Manage Gmail emails. Use this tool to:
- List and read emails
- Send emails
- Reply to emails
- Search emails
- Archive or delete emails
- Mark emails as read/unread`,
  inputSchema: z.object({
    action: z.enum([
      "list_emails",
      "read_email",
      "send_email",
      "reply_email",
      "search_emails",
      "archive_email",
      "delete_email",
      "mark_read",
      "mark_unread"
    ]).describe("The email action to perform"),
    maxResults: z.number().optional().default(10).describe("Maximum number of emails to return"),
    query: z.string().optional().describe("Search query for filtering emails"),
    emailId: z.string().optional().describe("Email ID for read/reply/archive/delete operations"),
    to: z.array(z.string()).optional().describe("Recipient email addresses"),
    subject: z.string().optional().describe("Email subject"),
    body: z.string().optional().describe("Email body content"),
    threadId: z.string().optional().describe("Thread ID for reply operations"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    data: z.any().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('📧 [Gmail Tool] Starting execution', { action: context.action });

    try {
      const integration = (mastra as any)?.getIntegration("connection:conn_google-mail_01K6QMFSDE7035TXBXN9GDKT7E");
      
      if (!integration) {
        logger?.error('❌ [Gmail Tool] Integration not found');
        return {
          success: false,
          message: "Gmail integration not configured",
        };
      }

      const api = integration.getApiClient();
      
      switch (context.action) {
        case "list_emails": {
          logger?.info('📋 [Gmail Tool] Listing emails');
          const response = await api.get("/gmail/v1/users/me/messages", {
            params: {
              maxResults: context.maxResults || 10,
              q: context.query,
            },
          });
          
          const emails = await Promise.all(
            (response.data.messages || []).slice(0, 5).map(async (msg: any) => {
              const details = await api.get(`/gmail/v1/users/me/messages/${msg.id}`);
              const headers = details.data.payload.headers;
              return {
                id: msg.id,
                threadId: msg.threadId,
                from: headers.find((h: any) => h.name === "From")?.value,
                subject: headers.find((h: any) => h.name === "Subject")?.value,
                date: headers.find((h: any) => h.name === "Date")?.value,
                snippet: details.data.snippet,
              };
            })
          );
          
          logger?.info('✅ [Gmail Tool] Emails retrieved', { count: emails.length });
          return {
            success: true,
            message: `Found ${response.data.resultSizeEstimate || 0} emails`,
            data: emails,
          };
        }
        
        case "read_email": {
          logger?.info('📖 [Gmail Tool] Reading email', { emailId: context.emailId });
          const response = await api.get(`/gmail/v1/users/me/messages/${context.emailId}`);
          const headers = response.data.payload.headers;
          
          let body = "";
          if (response.data.payload.body?.data) {
            body = Buffer.from(response.data.payload.body.data, "base64").toString();
          } else if (response.data.payload.parts) {
            const textPart = response.data.payload.parts.find((p: any) => p.mimeType === "text/plain");
            if (textPart?.body?.data) {
              body = Buffer.from(textPart.body.data, "base64").toString();
            }
          }
          
          logger?.info('✅ [Gmail Tool] Email read successfully');
          return {
            success: true,
            message: "Email retrieved successfully",
            data: {
              id: response.data.id,
              threadId: response.data.threadId,
              from: headers.find((h: any) => h.name === "From")?.value,
              to: headers.find((h: any) => h.name === "To")?.value,
              subject: headers.find((h: any) => h.name === "Subject")?.value,
              date: headers.find((h: any) => h.name === "Date")?.value,
              body,
            },
          };
        }
        
        case "send_email": {
          logger?.info('📤 [Gmail Tool] Sending email', { to: context.to, subject: context.subject });
          const email = [
            `To: ${context.to?.join(", ")}`,
            `Subject: ${context.subject}`,
            "",
            context.body,
          ].join("\n");
          
          const encodedEmail = Buffer.from(email).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
          
          const response = await api.post("/gmail/v1/users/me/messages/send", {
            raw: encodedEmail,
          });
          
          logger?.info('✅ [Gmail Tool] Email sent', { messageId: response.data.id });
          return {
            success: true,
            message: "Email sent successfully",
            data: response.data,
          };
        }
        
        case "reply_email": {
          logger?.info('↩️ [Gmail Tool] Replying to email', { emailId: context.emailId });
          const originalEmail = await api.get(`/gmail/v1/users/me/messages/${context.emailId}`);
          const headers = originalEmail.data.payload.headers;
          const originalFrom = headers.find((h: any) => h.name === "From")?.value;
          const originalSubject = headers.find((h: any) => h.name === "Subject")?.value;
          
          const email = [
            `To: ${originalFrom}`,
            `Subject: Re: ${originalSubject}`,
            `In-Reply-To: ${context.emailId}`,
            `References: ${context.emailId}`,
            "",
            context.body,
          ].join("\n");
          
          const encodedEmail = Buffer.from(email).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
          
          const response = await api.post("/gmail/v1/users/me/messages/send", {
            raw: encodedEmail,
            threadId: context.threadId || originalEmail.data.threadId,
          });
          
          logger?.info('✅ [Gmail Tool] Reply sent', { messageId: response.data.id });
          return {
            success: true,
            message: "Reply sent successfully",
            data: response.data,
          };
        }
        
        case "search_emails": {
          logger?.info('🔍 [Gmail Tool] Searching emails', { query: context.query });
          const response = await api.get("/gmail/v1/users/me/messages", {
            params: {
              maxResults: context.maxResults || 10,
              q: context.query,
            },
          });
          
          logger?.info('✅ [Gmail Tool] Search completed', { count: response.data.resultSizeEstimate });
          return {
            success: true,
            message: `Found ${response.data.resultSizeEstimate || 0} matching emails`,
            data: response.data.messages,
          };
        }
        
        case "archive_email": {
          logger?.info('📦 [Gmail Tool] Archiving email', { emailId: context.emailId });
          await api.post(`/gmail/v1/users/me/messages/${context.emailId}/modify`, {
            removeLabelIds: ["INBOX"],
          });
          
          logger?.info('✅ [Gmail Tool] Email archived');
          return {
            success: true,
            message: "Email archived successfully",
          };
        }
        
        case "delete_email": {
          logger?.info('🗑️ [Gmail Tool] Deleting email', { emailId: context.emailId });
          await api.delete(`/gmail/v1/users/me/messages/${context.emailId}`);
          
          logger?.info('✅ [Gmail Tool] Email deleted');
          return {
            success: true,
            message: "Email deleted successfully",
          };
        }
        
        case "mark_read": {
          logger?.info('✉️ [Gmail Tool] Marking email as read', { emailId: context.emailId });
          await api.post(`/gmail/v1/users/me/messages/${context.emailId}/modify`, {
            removeLabelIds: ["UNREAD"],
          });
          
          logger?.info('✅ [Gmail Tool] Email marked as read');
          return {
            success: true,
            message: "Email marked as read",
          };
        }
        
        case "mark_unread": {
          logger?.info('📬 [Gmail Tool] Marking email as unread', { emailId: context.emailId });
          await api.post(`/gmail/v1/users/me/messages/${context.emailId}/modify`, {
            addLabelIds: ["UNREAD"],
          });
          
          logger?.info('✅ [Gmail Tool] Email marked as unread');
          return {
            success: true,
            message: "Email marked as unread",
          };
        }
        
        default:
          return {
            success: false,
            message: "Invalid action specified",
          };
      }
    } catch (error: any) {
      logger?.error('❌ [Gmail Tool] Error', { error: error.message });
      return {
        success: false,
        message: `Error: ${error.message}`,
      };
    }
  },
});
