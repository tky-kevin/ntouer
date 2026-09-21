export function FilledNavIcon({ name }: { name: 'home' | 'grades' | 'timetable' | 'calendar' }) {
  const paths = {
    home: 'M2 10.5 12 2l10 8.5-1.6 1.9L20 12v9h-6v-7h-4v7H4v-9l-.4.4L2 10.5Z',
    grades:
      'M2 4c3.8-1.5 6.8-1 9 1v16c-2.2-2-5.2-2.5-9-1V4Zm11 1c2.2-2 5.2-2.5 9-1v16c-3.8-1.5-6.8-1-9 1V5Z',
    timetable: 'M3 3h8v8H3V3Zm10 0h8v8h-8V3ZM3 13h8v8H3v-8Zm10 0h8v8h-8v-8Z',
    calendar:
      'M6 2h2v3h8V2h2v3h3v17H3V5h3V2ZM5 10v2h14v-2H5Zm2 4v2h2v-2H7Zm4 0v2h2v-2h-2Zm4 0v2h2v-2h-2Zm-8 4v2h2v-2H7Zm4 0v2h2v-2h-2Z',
  };
  return (
    <svg className="filled-nav-icon" width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" fillRule="evenodd" d={paths[name]} />
    </svg>
  );
}
