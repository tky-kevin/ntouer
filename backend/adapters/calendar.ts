import { calendarCopies } from './calendar-copy.ts';
import { load } from 'cheerio';
import type { CampusEvent } from '../../packages/contracts/index.ts';
import { ProtocolError } from './ntou/http.ts';
import { CALENDAR_INDEX_URL, calendarSource, calendarHtml } from './calendar-source.ts';
export const CALENDAR_URL = 'https://academic.ntou.edu.tw/p/405-1005-123146,c834.php?Lang=zh-tw';
export type SchoolCalendar = {
  events: CampusEvent[];
  start: string;
  end: string;
  excludedDates: string[];
  sourceUrl: string;
  checkedAt: string;
};
const months = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
function date(year: number, month: number, day: number) {
  const value = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) !== value)
    throw new ProtocolError('CALENDAR_CHANGED');
  return value;
}
export function parseCalendar(
  html: string,
  term: string,
  sourceUrl = CALENDAR_URL,
): SchoolCalendar {
  const $ = load(html);
  let selected = false,
    found = false,
    start = '',
    end = '';
  let spans: { text: string; left: number }[] = [];
  const events: CampusEvent[] = [],
    excluded = new Set<string>();
  // Older announcements place the semester heading before a table, sometimes in a div.
  for (const row of $('table tr, p, div').toArray()) {
    const cells = $(row).children('td,th').toArray();
    const text = $(row).text().replace(/\s/g, '');
    const title =
      row.tagName === 'tr'
        ? text.match(/國立臺灣海洋大學(\d+)學年度第([12])學期行事曆/)
        : text.match(/^國立臺灣海洋大學(\d+)學年度第([12])學期行事曆$/);
    if (title) {
      selected = `${title[1]}-${title[2]}` === term;
      found ||= selected;
      spans = [];
      continue;
    }
    if (!selected || !cells.length) continue;
    const columns: string[] = [];
    spans.forEach((span, i) => {
      if (span?.left > 0) {
        columns[i] = span.text;
        span.left--;
      }
    });
    let column = 0;
    for (const cell of cells) {
      while (columns[column] !== undefined) column++;
      const text = $(cell).text().trim(),
        width = Number($(cell).attr('colspan') || 1),
        height = Number($(cell).attr('rowspan') || 1);
      for (let i = 0; i < width; i++) {
        columns[column + i] = text;
        if (height > 1) spans[column + i] = { text, left: height - 1 };
      }
      column += width;
    }
    const yearMatch = columns[0]?.match(/^(\d+)\s*年$/),
      month = months.indexOf(columns[1]?.replace(/\s|月/g, '')) + 1;
    if (!yearMatch || !month || columns.length !== 11) continue;
    const year = Number(yearMatch[1]) + 1911;
    if (/^[一二三四五六七八九十]+$/.test(columns[2])) {
      const days = columns
        .slice(3, 10)
        .filter((d) => /^\d{1,2}$/.test(d))
        .map((d) => date(year, month, Number(d)));
      if (days.length) end = days[days.length - 1];
    }
    const entries = [
      ...columns[10].matchAll(
        /[（(]\s*((?:\d{1,2}\/)?\d{1,2})(?:\s*[-~～]\s*((?:\d{1,2}\/)?\d{1,2}))?\s*[）)]\s*([\s\S]*?)(?=[（(]\s*(?:\d{1,2}\/)?\d{1,2}(?:\s*[-~～]|\s*[）)])|$)/g,
      ),
    ];
    if (columns[10] && !entries.length) throw new ProtocolError('CALENDAR_CHANGED');
    for (const entry of entries) {
      const parse = (value: string, defaultMonth: number) => {
        const parts = value.split('/').map(Number);
        return { month: parts.length === 2 ? parts[0] : defaultMonth, day: parts.at(-1)! };
      };
      const a = parse(entry[1], month),
        b = parse(entry[2] || entry[1], a.month);
      const from = date(year, a.month, a.day),
        to = date(year + (b.month < a.month ? 1 : 0), b.month, b.day),
        text = entry[3].replace(/\s+/g, ' ').trim();
      if (!text || to < from || (Date.parse(to) - Date.parse(from)) / 86400000 > 100)
        throw new ProtocolError('CALENDAR_CHANGED');
      if (text.includes('開始上課')) start = from;
      events.push({
        id: `school-${term}-${from}-${events.length}`,
        title: text,
        date: from,
        endDate: to,
        start: '',
        end: '',
        room: '',
        category: '校務',
        description: '校方行事曆公告；個別課程異動請依教師通知。',
        sourceUrl,
      });
      if (/[（(](?:放假|補假)[）)]|該日課程由教師自行擇期補課/.test(text)) {
        for (let stamp = Date.parse(from); stamp <= Date.parse(to); stamp += 86400000)
          excluded.add(new Date(stamp).toISOString().slice(0, 10));
      }
    }
  }
  if (!found || !start || !end || end < start || !events.length)
    throw new ProtocolError('CALENDAR_CHANGED');
  return {
    events,
    start,
    end,
    excludedDates: [...excluded].sort(),
    sourceUrl,
    checkedAt: new Date().toISOString(),
  };
}
export async function fetchCalendar(term: string, transport: typeof fetch = fetch) {
  if (!/^\d{3}-[12]$/.test(term)) throw new ProtocolError('CALENDAR_TERM_UNAVAILABLE');
  const signal = AbortSignal.timeout(10000);
  const source = calendarSource(await calendarHtml(CALENDAR_INDEX_URL, transport, signal), term);
  return parseCalendar(await calendarHtml(source, transport, signal), term, source);
}

export async function loadCalendar(
  term: string,
  transport: typeof fetch = fetch,
): Promise<(SchoolCalendar & { delivery: 'live' | 'verified-copy' }) | null> {
  try {
    return { ...(await fetchCalendar(term, transport)), delivery: 'live' };
  } catch (error) {
    const copy = calendarCopies[term];
    console.warn(
      JSON.stringify({
        event: 'calendar_fetch_failed',
        code: error instanceof ProtocolError ? error.code : 'CALENDAR_NETWORK_ERROR',
        fallback: Boolean(copy),
      }),
    );
    // Only explicitly reviewed terms may use a bundled copy; never project it into another year.
    return copy ? { ...structuredClone(copy), delivery: 'verified-copy' } : null;
  }
}
