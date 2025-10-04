import { createTool } from "@mastra/core/tools";
import { z } from "zod";

export const googleDocsTool = createTool({
  id: "google-docs-tool",
  description: `Manage Google Docs documents. Use this tool to:
- Create new documents
- Read document content
- Update document content
- Append text to documents
- Get document structure and formatting`,
  inputSchema: z.object({
    action: z.enum([
      "create_doc",
      "read_doc",
      "update_doc",
      "append_text",
      "get_doc_info"
    ]).describe("The Docs action to perform"),
    title: z.string().optional().describe("Document title for new documents"),
    documentId: z.string().optional().describe("Document ID for operations"),
    content: z.string().optional().describe("Text content to write or append"),
    index: z.number().optional().default(1).describe("Position to insert text (1 for start)"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    data: z.any().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('📝 [Google Docs Tool] Starting execution', { action: context.action });

    try {
      const integration = (mastra as any)?.getIntegration("connection:conn_google-docs_01K6QMGHHCBYJK67TXMV38W53Y");
      
      if (!integration) {
        logger?.error('❌ [Google Docs Tool] Integration not found');
        return {
          success: false,
          message: "Google Docs integration not configured",
        };
      }

      const api = integration.getApiClient();
      
      switch (context.action) {
        case "create_doc": {
          logger?.info('➕ [Google Docs Tool] Creating document', { title: context.title });
          const response = await api.post("/docs/v1/documents", {
            title: context.title || "Untitled Document",
          });
          
          logger?.info('✅ [Google Docs Tool] Document created', { documentId: response.data.documentId });
          return {
            success: true,
            message: `Document "${context.title}" created successfully`,
            data: {
              documentId: response.data.documentId,
              title: response.data.title,
              url: `https://docs.google.com/document/d/${response.data.documentId}/edit`,
            },
          };
        }
        
        case "read_doc": {
          logger?.info('📖 [Google Docs Tool] Reading document', { documentId: context.documentId });
          const response = await api.get(`/docs/v1/documents/${context.documentId}`);
          
          let text = "";
          if (response.data.body?.content) {
            for (const element of response.data.body.content) {
              if (element.paragraph) {
                for (const elem of element.paragraph.elements || []) {
                  if (elem.textRun?.content) {
                    text += elem.textRun.content;
                  }
                }
              }
            }
          }
          
          logger?.info('✅ [Google Docs Tool] Document read', { length: text.length });
          return {
            success: true,
            message: "Document content retrieved successfully",
            data: {
              title: response.data.title,
              documentId: response.data.documentId,
              content: text,
              url: `https://docs.google.com/document/d/${response.data.documentId}/edit`,
            },
          };
        }
        
        case "update_doc": {
          logger?.info('✏️ [Google Docs Tool] Updating document', { documentId: context.documentId });
          const requests = [
            {
              insertText: {
                location: {
                  index: context.index || 1,
                },
                text: context.content,
              },
            },
          ];
          
          const response = await api.post(
            `/docs/v1/documents/${context.documentId}:batchUpdate`,
            { requests }
          );
          
          logger?.info('✅ [Google Docs Tool] Document updated');
          return {
            success: true,
            message: "Document updated successfully",
            data: response.data,
          };
        }
        
        case "append_text": {
          logger?.info('➕ [Google Docs Tool] Appending text', { documentId: context.documentId });
          const docResponse = await api.get(`/docs/v1/documents/${context.documentId}`);
          const endIndex = docResponse.data.body.content[docResponse.data.body.content.length - 1].endIndex - 1;
          
          const requests = [
            {
              insertText: {
                location: {
                  index: endIndex,
                },
                text: context.content,
              },
            },
          ];
          
          const response = await api.post(
            `/docs/v1/documents/${context.documentId}:batchUpdate`,
            { requests }
          );
          
          logger?.info('✅ [Google Docs Tool] Text appended');
          return {
            success: true,
            message: "Text appended successfully",
            data: response.data,
          };
        }
        
        case "get_doc_info": {
          logger?.info('ℹ️ [Google Docs Tool] Getting document info', { documentId: context.documentId });
          const response = await api.get(`/docs/v1/documents/${context.documentId}`);
          
          logger?.info('✅ [Google Docs Tool] Document info retrieved');
          return {
            success: true,
            message: "Document information retrieved successfully",
            data: {
              title: response.data.title,
              documentId: response.data.documentId,
              revisionId: response.data.revisionId,
              url: `https://docs.google.com/document/d/${response.data.documentId}/edit`,
            },
          };
        }
        
        default:
          return {
            success: false,
            message: "Invalid action specified",
          };
      }
    } catch (error: any) {
      logger?.error('❌ [Google Docs Tool] Error', { error: error.message });
      return {
        success: false,
        message: `Error: ${error.message}`,
      };
    }
  },
});
