import { createTool } from "@mastra/core/tools";
import { z } from "zod";

export const googleCalendarTool = createTool({
  id: "google-calendar-tool",
  description: `Manage Google Calendar events. Use this tool to:
- List upcoming events
- Create new calendar events
- Update existing events
- Delete events
- Check availability for scheduling`,
  inputSchema: z.object({
    action: z.enum([
      "list_events",
      "create_event",
      "update_event",
      "delete_event",
      "check_availability"
    ]).describe("The calendar action to perform"),
    timeMin: z.string().optional().describe("Start time for listing events (ISO 8601 format)"),
    timeMax: z.string().optional().describe("End time for listing events (ISO 8601 format)"),
    maxResults: z.number().optional().default(10).describe("Maximum number of events to return"),
    summary: z.string().optional().describe("Event title/summary"),
    description: z.string().optional().describe("Event description"),
    startDateTime: z.string().optional().describe("Event start time (ISO 8601 format)"),
    endDateTime: z.string().optional().describe("Event end time (ISO 8601 format)"),
    eventId: z.string().optional().describe("Event ID for update/delete operations"),
    attendees: z.array(z.string()).optional().describe("List of attendee email addresses"),
    location: z.string().optional().describe("Event location"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    data: z.any().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🗓️ [Google Calendar Tool] Starting execution', { action: context.action });

    try {
      const integration = (mastra as any)?.getIntegration("connection:conn_google-calendar_01K6QMC73PAFADS58QCM7STBK2");
      
      if (!integration) {
        logger?.error('❌ [Google Calendar Tool] Integration not found');
        return {
          success: false,
          message: "Google Calendar integration not configured",
        };
      }

      const api = integration.getApiClient();
      
      switch (context.action) {
        case "list_events": {
          logger?.info('📋 [Google Calendar Tool] Listing events');
          const now = new Date().toISOString();
          const response = await api.get("/calendar/v3/calendars/primary/events", {
            params: {
              timeMin: context.timeMin || now,
              timeMax: context.timeMax,
              maxResults: context.maxResults || 10,
              singleEvents: true,
              orderBy: "startTime",
            },
          });
          
          logger?.info('✅ [Google Calendar Tool] Events retrieved', { count: response.data.items?.length });
          return {
            success: true,
            message: `Found ${response.data.items?.length || 0} events`,
            data: response.data.items,
          };
        }
        
        case "create_event": {
          logger?.info('➕ [Google Calendar Tool] Creating event', { summary: context.summary });
          const eventData = {
            summary: context.summary,
            description: context.description,
            start: {
              dateTime: context.startDateTime,
              timeZone: "UTC",
            },
            end: {
              dateTime: context.endDateTime,
              timeZone: "UTC",
            },
            attendees: context.attendees?.map(email => ({ email })),
            location: context.location,
          };
          
          const response = await api.post("/calendar/v3/calendars/primary/events", eventData);
          
          logger?.info('✅ [Google Calendar Tool] Event created', { eventId: response.data.id });
          return {
            success: true,
            message: `Event "${context.summary}" created successfully`,
            data: response.data,
          };
        }
        
        case "update_event": {
          logger?.info('✏️ [Google Calendar Tool] Updating event', { eventId: context.eventId });
          const updateData: any = {};
          if (context.summary) updateData.summary = context.summary;
          if (context.description) updateData.description = context.description;
          if (context.startDateTime) updateData.start = { dateTime: context.startDateTime, timeZone: "UTC" };
          if (context.endDateTime) updateData.end = { dateTime: context.endDateTime, timeZone: "UTC" };
          if (context.attendees) updateData.attendees = context.attendees.map(email => ({ email }));
          if (context.location) updateData.location = context.location;
          
          const response = await api.patch(
            `/calendar/v3/calendars/primary/events/${context.eventId}`,
            updateData
          );
          
          logger?.info('✅ [Google Calendar Tool] Event updated', { eventId: context.eventId });
          return {
            success: true,
            message: `Event updated successfully`,
            data: response.data,
          };
        }
        
        case "delete_event": {
          logger?.info('🗑️ [Google Calendar Tool] Deleting event', { eventId: context.eventId });
          await api.delete(`/calendar/v3/calendars/primary/events/${context.eventId}`);
          
          logger?.info('✅ [Google Calendar Tool] Event deleted', { eventId: context.eventId });
          return {
            success: true,
            message: `Event deleted successfully`,
          };
        }
        
        case "check_availability": {
          logger?.info('🔍 [Google Calendar Tool] Checking availability');
          const response = await api.get("/calendar/v3/calendars/primary/events", {
            params: {
              timeMin: context.timeMin,
              timeMax: context.timeMax,
              singleEvents: true,
              orderBy: "startTime",
            },
          });
          
          const busySlots = response.data.items?.map((event: any) => ({
            start: event.start.dateTime || event.start.date,
            end: event.end.dateTime || event.end.date,
            summary: event.summary,
          }));
          
          logger?.info('✅ [Google Calendar Tool] Availability checked', { busySlots: busySlots?.length });
          return {
            success: true,
            message: `Found ${busySlots?.length || 0} busy time slots`,
            data: busySlots,
          };
        }
        
        default:
          return {
            success: false,
            message: "Invalid action specified",
          };
      }
    } catch (error: any) {
      logger?.error('❌ [Google Calendar Tool] Error', { error: error.message });
      return {
        success: false,
        message: `Error: ${error.message}`,
      };
    }
  },
});
