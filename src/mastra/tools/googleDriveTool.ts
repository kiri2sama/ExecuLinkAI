import { createTool } from "@mastra/core/tools";
import { z } from "zod";

export const googleDriveTool = createTool({
  id: "google-drive-tool",
  description: `Manage Google Drive files and folders. Use this tool to:
- List files and folders
- Search for files
- Create folders
- Upload files
- Share files
- Delete files
- Get file metadata`,
  inputSchema: z.object({
    action: z.enum([
      "list_files",
      "search_files",
      "create_folder",
      "get_file",
      "share_file",
      "delete_file",
      "get_file_metadata"
    ]).describe("The Drive action to perform"),
    maxResults: z.number().optional().default(10).describe("Maximum number of files to return"),
    query: z.string().optional().describe("Search query for filtering files"),
    fileId: z.string().optional().describe("File ID for operations"),
    folderName: z.string().optional().describe("Name of folder to create"),
    parentId: z.string().optional().describe("Parent folder ID"),
    emailAddress: z.string().optional().describe("Email address to share file with"),
    role: z.enum(["reader", "writer", "commenter", "owner"]).optional().describe("Permission role when sharing"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    data: z.any().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('📁 [Google Drive Tool] Starting execution', { action: context.action });

    try {
      const integration = (mastra as any)?.getIntegration("connection:conn_google-drive_01K6QMD8JWHDVM6K1V6CXQQFFN");
      
      if (!integration) {
        logger?.error('❌ [Google Drive Tool] Integration not found');
        return {
          success: false,
          message: "Google Drive integration not configured",
        };
      }

      const api = integration.getApiClient();
      
      switch (context.action) {
        case "list_files": {
          logger?.info('📋 [Google Drive Tool] Listing files');
          const response = await api.get("/drive/v3/files", {
            params: {
              pageSize: context.maxResults || 10,
              fields: "files(id, name, mimeType, createdTime, modifiedTime, size, webViewLink)",
              orderBy: "modifiedTime desc",
            },
          });
          
          logger?.info('✅ [Google Drive Tool] Files retrieved', { count: response.data.files?.length });
          return {
            success: true,
            message: `Found ${response.data.files?.length || 0} files`,
            data: response.data.files,
          };
        }
        
        case "search_files": {
          logger?.info('🔍 [Google Drive Tool] Searching files', { query: context.query });
          const response = await api.get("/drive/v3/files", {
            params: {
              pageSize: context.maxResults || 10,
              q: context.query,
              fields: "files(id, name, mimeType, createdTime, modifiedTime, size, webViewLink)",
            },
          });
          
          logger?.info('✅ [Google Drive Tool] Search completed', { count: response.data.files?.length });
          return {
            success: true,
            message: `Found ${response.data.files?.length || 0} matching files`,
            data: response.data.files,
          };
        }
        
        case "create_folder": {
          logger?.info('➕ [Google Drive Tool] Creating folder', { folderName: context.folderName });
          const fileMetadata = {
            name: context.folderName,
            mimeType: "application/vnd.google-apps.folder",
            ...(context.parentId && { parents: [context.parentId] }),
          };
          
          const response = await api.post("/drive/v3/files", fileMetadata, {
            params: {
              fields: "id, name, webViewLink",
            },
          });
          
          logger?.info('✅ [Google Drive Tool] Folder created', { folderId: response.data.id });
          return {
            success: true,
            message: `Folder "${context.folderName}" created successfully`,
            data: response.data,
          };
        }
        
        case "get_file": {
          logger?.info('📄 [Google Drive Tool] Getting file', { fileId: context.fileId });
          const response = await api.get(`/drive/v3/files/${context.fileId}`, {
            params: {
              fields: "id, name, mimeType, createdTime, modifiedTime, size, webViewLink, description, owners",
            },
          });
          
          logger?.info('✅ [Google Drive Tool] File retrieved');
          return {
            success: true,
            message: "File retrieved successfully",
            data: response.data,
          };
        }
        
        case "share_file": {
          logger?.info('🔗 [Google Drive Tool] Sharing file', { fileId: context.fileId, email: context.emailAddress });
          const permission = {
            type: "user",
            role: context.role || "reader",
            emailAddress: context.emailAddress,
          };
          
          const response = await api.post(
            `/drive/v3/files/${context.fileId}/permissions`,
            permission,
            {
              params: {
                sendNotificationEmail: true,
              },
            }
          );
          
          logger?.info('✅ [Google Drive Tool] File shared', { permissionId: response.data.id });
          return {
            success: true,
            message: `File shared with ${context.emailAddress}`,
            data: response.data,
          };
        }
        
        case "delete_file": {
          logger?.info('🗑️ [Google Drive Tool] Deleting file', { fileId: context.fileId });
          await api.delete(`/drive/v3/files/${context.fileId}`);
          
          logger?.info('✅ [Google Drive Tool] File deleted');
          return {
            success: true,
            message: "File deleted successfully",
          };
        }
        
        case "get_file_metadata": {
          logger?.info('ℹ️ [Google Drive Tool] Getting file metadata', { fileId: context.fileId });
          const response = await api.get(`/drive/v3/files/${context.fileId}`, {
            params: {
              fields: "*",
            },
          });
          
          logger?.info('✅ [Google Drive Tool] Metadata retrieved');
          return {
            success: true,
            message: "File metadata retrieved successfully",
            data: response.data,
          };
        }
        
        default:
          return {
            success: false,
            message: "Invalid action specified",
          };
      }
    } catch (error: any) {
      logger?.error('❌ [Google Drive Tool] Error', { error: error.message });
      return {
        success: false,
        message: `Error: ${error.message}`,
      };
    }
  },
});
