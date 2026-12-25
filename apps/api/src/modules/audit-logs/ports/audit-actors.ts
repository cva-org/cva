export type AuditActor = {
  id: string;
  email: string;
  fullName: string;
};

/** Who did the logged actions, owned by the users module. */
export abstract class AuditActors {
  /** Actors by user id; unknown ids are missing from the map. */
  abstract byIds(userIds: string[]): Promise<Map<string, AuditActor>>;
}
