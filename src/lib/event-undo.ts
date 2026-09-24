import type { CampusEvent } from '../../packages/contracts/index.ts';
import type { Workspace } from '../platform/workspace-model.ts';
import { calendars } from './calendar-categories.ts';

export type DeletedEvent = { owner: string; event: CampusEvent; calendarId?: string };

/** Restore only the removed event into the latest workspace, never an old workspace snapshot. */
export function restoreEvent(workspace: Workspace, deleted: DeletedEvent): Workspace {
  if (workspace.owner !== deleted.owner) throw Error('帳號已切換，無法復原此活動。');
  if (workspace.events.some((event) => event.id === deleted.event.id))
    throw Error('這個活動已存在，未覆寫目前內容。');
  const calendarId = calendars(workspace).some((c) => c.id === deleted.calendarId)
    ? deleted.calendarId!
    : 'personal';
  return {
    ...workspace,
    events: [...workspace.events, deleted.event],
    eventCalendarIds: { ...workspace.eventCalendarIds, [deleted.event.id]: calendarId },
  };
}
