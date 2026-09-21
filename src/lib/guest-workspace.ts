import type { Workspace } from '../platform/workspace-model.ts';

// Only guest custom content is adopted. Account records win ID/key conflicts;
// school snapshots, history and account identity always remain the account's.
export function mergeGuestWorkspace(account: Workspace, guest: Workspace): Workspace {
  if (guest.owner !== 'local' || account.owner === 'local' || !account.owner)
    throw new Error('工作區帳號不符，未合併訪客資料');
  return {
    ...account,
    events: [
      ...account.events,
      ...guest.events.filter((e) => !account.events.some((x) => x.id === e.id)),
    ],
    courses: [
      ...account.courses,
      ...guest.courses.filter((c) => !account.courses.some((x) => x.id === c.id)),
    ],
    edits: { ...guest.edits, ...account.edits },
    calendarCategories: [
      ...new Map(
        [...(guest.calendarCategories || []), ...(account.calendarCategories || [])].map((c) => [
          c.id,
          c,
        ]),
      ).values(),
    ],
    eventCalendarIds: { ...guest.eventCalendarIds, ...account.eventCalendarIds },
  };
}
