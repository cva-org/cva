export const SERVICE_NAMES = ['api', 'notification'] as const;
export type ServiceName = (typeof SERVICE_NAMES)[number];
