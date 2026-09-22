import { load } from 'cheerio';
import { ProtocolError, readLimited } from './ntou/http.ts';

export const CALENDAR_INDEX_URL = 'https://academic.ntou.edu.tw/p/412-1005-834.php?Lang=zh-tw';

// The directory chooses an announcement; it cannot choose a different fetch host or protocol.
export function calendarSource(html: string, term: string): string {
  if (!/^\d{3}-[12]$/.test(term)) throw new ProtocolError('CALENDAR_TERM_UNAVAILABLE');
  const $ = load(html);
  const sources = new Set<string>();
  for (const anchor of $('a[href]').toArray()) {
    const title = $(anchor).text().replace(/\s/g, '');
    if (title !== `國立臺灣海洋大學${term.split('-')[0]}學年度行事曆`) continue;
    let url: URL;
    try {
      url = new URL($(anchor).attr('href')!, CALENDAR_INDEX_URL);
    } catch {
      throw new ProtocolError('CALENDAR_SOURCE_CHANGED');
    }
    if (
      url.origin !== 'https://academic.ntou.edu.tw' ||
      url.username ||
      url.password ||
      url.hash ||
      !/^\/p\/405-1005-\d+,c834\.php$/.test(url.pathname) ||
      url.search !== '?Lang=zh-tw'
    )
      throw new ProtocolError('CALENDAR_SOURCE_CHANGED');
    sources.add(url.href);
  }
  if (sources.size !== 1) throw new ProtocolError('CALENDAR_SOURCE_CHANGED');
  return [...sources][0];
}

export async function calendarHtml(url: string, transport: typeof fetch, signal: AbortSignal) {
  const response = await transport(url, { redirect: 'error', signal });
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) {
    await response.body?.cancel();
    throw new ProtocolError(`CALENDAR_UNAVAILABLE_${response.status}`);
  }
  return new TextDecoder().decode(await readLimited(response));
}
