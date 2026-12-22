import { apiClient } from "./apiClient";
import { logger } from "@/lib/logger";

const AUDIT_ENDPOINT = import.meta.env.VITE_AUDIT_LOG_URL ?? "/api/v1/audit-log";

/**
 * What only the client knows. Everything else the backend records itself, and it
 * adds who, which study and when to these as well.
 */
interface ClientAuditEvent {
  eventType: "report_opened";
  reportId: string;
}

export const auditLogger = {
  async logEvent(event: ClientAuditEvent) {
    try {
      await apiClient.post(AUDIT_ENDPOINT, event);
    } catch (error) {
      // Non-blocking: audit logging must not break workflow
      logger.warn("Audit log failed", error);
    }
  },
};
