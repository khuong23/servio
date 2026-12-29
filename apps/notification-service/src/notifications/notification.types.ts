export const NOTIFICATION_RESOURCE_TYPES = [
  'MODEL_CATALOGUE',
  'CUSTOMER_SITES',
  'CUSTOMER_ACCOUNT',
  'EQUIPMENT_HANDOVER',
  'QR_INQUIRY',
  'ISSUE_REPORT',
  'SERVICE_REQUEST',
  'WORK_ORDER',
  'MAINTENANCE_TASK',
  'EQUIPMENT',
  'WAREHOUSE_SUPPORT',
  'RESTOCK',
  'STOCK',
] as const;

export type NotificationResourceType =
  (typeof NOTIFICATION_RESOURCE_TYPES)[number];

export interface NotificationResponse {
  id: string;
  eventType: string;
  title: string;
  body: string;
  resourceType: NotificationResourceType | null;
  resourceId: string | null;
  createdAt: Date;
  readAt: Date | null;
}
