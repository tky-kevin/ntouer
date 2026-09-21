import type { Course, EnrolledCourse } from '../../packages/contracts/index.ts';

/** Meeting IDs retain their enrollment identity, including distinct sections. */
export function courseScheduleNote(course: EnrolledCourse, meetings: Course[]): string {
  const slots = meetings.filter(
    (slot) => slot.id === course.id || slot.id.startsWith(`${course.id}-`),
  );
  if (!slots.length) return '尚無上課時段；課程仍保留在清單中';
  const rooms = [...new Set(slots.map((slot) => slot.room).filter(Boolean))];
  return rooms.length > 1 ? `不同節次使用不同教室：${rooms.join('、')}，請依課表格子查看` : '';
}
