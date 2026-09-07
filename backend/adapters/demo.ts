import type { Course, CampusEvent } from '../../packages/contracts/index.ts';
export const DEMO_TODAY = '2026-09-07';
export const TERM_START = '2026-09-07';
export const TERM_END = '2027-01-15';
export const courses: Course[] = [
  { id: 'calculus', title: '微積分', room: 'MAF201', teacher: '陳老師', day: 1, start: '09:10', end: '10:00', credits: 3 },
  { id: 'programming', title: '程式設計', room: 'INS101', teacher: '林老師', day: 1, start: '13:10', end: '15:00', credits: 3 },
  { id: 'english', title: '大一英文', room: 'BOH302', teacher: '王老師', day: 2, start: '10:10', end: '12:00', credits: 2 },
  { id: 'physics', title: '普通物理', room: 'SCI203', teacher: '李老師', day: 2, start: '14:10', end: '16:00', credits: 3 },
  { id: 'ocean', title: '海洋科學導論', room: 'OCE101', teacher: '吳老師', day: 3, start: '09:10', end: '12:00', credits: 3 },
  { id: 'lab', title: '程式設計實習', room: 'INS102', teacher: '林老師', day: 4, start: '13:10', end: '15:00', credits: 1 },
  { id: 'sport', title: '體育', room: '體育館', teacher: '黃老師', day: 5, start: '10:10', end: '12:00', credits: 0 },
];
export const calendarEvents: CampusEvent[] = [
  { id: 'welcome', title: '社團迎新', date: '2026-09-07', start: '18:00', end: '20:00', room: '海洋廳', category: '活動', description: '認識新朋友，一起探索這學期的社團活動。此活動為模擬資料。' },
  { id: 'add-drop', title: '加退選截止', date: '2026-09-18', start: '', end: '', room: '校務系統', category: '校務', description: '記得確認本學期選課結果。日期為原型示意，請以學校正式公告為準。' },
  { id: 'maker', title: '創客工作坊', date: '2026-09-16', start: '18:30', end: '20:30', room: '學生活動中心', category: '活動', description: '用一個晚上完成自己的第一件作品。此活動為模擬資料。' },
  { id: 'midterm', title: '期中考', date: '2026-11-02', start: '', end: '', room: '依各課程公告', category: '校務', description: '期中考週開始。此日期僅作模擬，並非海大正式行事曆。' },
  { id: 'final', title: '期末考', date: '2027-01-11', start: '', end: '', room: '依各課程公告', category: '校務', description: '期末考週開始。此日期僅作模擬，並非海大正式行事曆。' },
];
export const gradeTerms = {
  '114-2': [
    { title: '微積分（二）', credits: 3, score: 88, type: '必修' },
    { title: '程式設計（二）', credits: 3, score: 94, type: '必修' },
    { title: '普通物理（二）', credits: 3, score: 82, type: '必修' },
    { title: '大一英文（二）', credits: 2, score: 90, type: '必修' },
    { title: '海洋環境與永續', credits: 2, score: 92, type: '通識' },
    { title: '線性代數', credits: 3, score: 85, type: '選修' },
  ],
  '114-1': [
    { title: '微積分（一）', credits: 3, score: 84, type: '必修' },
    { title: '程式設計（一）', credits: 3, score: 91, type: '必修' },
    { title: '普通物理（一）', credits: 3, score: 79, type: '必修' },
    { title: '大一英文（一）', credits: 2, score: 87, type: '必修' },
    { title: '文學與生活', credits: 2, score: 89, type: '通識' },
  ],
};
