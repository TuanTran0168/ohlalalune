/**
 * A guest who goes from one room to the next has shown their name already, so
 * the next room lets them in without the scene at the door. Only this page
 * remembers it: a link or a reload starts at the door like for everybody.
 */
let expectedAt: string | null = null;

export function walkOverTo(showId: string): void {
  expectedAt = showId;
}

export const isWalkingOverTo = (showId: string): boolean => expectedAt === showId;

export function arrive(): void {
  expectedAt = null;
}
