import { load } from 'cheerio';
import type { AcademicSnapshot, Grade } from '../../../packages/contracts/index.ts';
import { AisSession, ProtocolError, aisUrl } from './http.ts';
import { formFields, requireAuthenticated } from './forms.ts';
import { openMenu } from './menu.ts';
export function parseGrades(
  html: string,
  username: string,
): { terms: Record<string, Grade[]>; status: NonNullable<AcademicSnapshot['gradesStatus']> } {
  const $ = load(html);
  if ($('#M_STNO').text().trim().toUpperCase() !== username.toUpperCase())
    throw new ProtocolError('STUDENT_IDENTITY_MISMATCH');
  const rows = $('#DataGrid tr').toArray();
  // An initial detail shell has no grid. It is NOT evidence of an empty transcript.
  if (!rows.length) throw new ProtocolError('GRADES_CHANGED');
  const headers = $(rows[0])
    .children('th,td')
    .toArray()
    .map((e) => $(e).text().trim());
  if (
    !['學年期', '課號', '學分數', '選別', '課程名稱', '學期總成績'].every((h) =>
      headers.includes(h),
    )
  )
    throw new ProtocolError('GRADES_CHANGED');
  const grouped: Record<string, Grade[]> = {};
  for (const row of rows.slice(1)) {
    const cells = $(row)
      .children('td')
      .toArray()
      .map((e) => $(e).text().trim());
    if (!cells.length) continue;
    if (cells.length !== headers.length) throw new ProtocolError('GRADES_CHANGED');
    const get = (header: string) => cells[headers.indexOf(header)];
    const term = get('學年期'),
      title = get('課程名稱'),
      code = get('課號'),
      creditText = get('學分數'),
      value = get('學期總成績');
    const conduct = title === '操行成績' && !code && !creditText;
    if (
      !/^\d{3}\d$/.test(term) ||
      !title ||
      (!conduct && (!code || !/^\d+(\.\d+)?$/.test(creditText))) ||
      value.length > 40
    )
      throw new ProtocolError('GRADES_CHANGED');
    const credits = Number(creditText),
      score = /^\d+(\.\d+)?$/.test(value) ? Number(value) : null;
    if (credits > 30 || (score !== null && score > 100)) throw new ProtocolError('GRADES_CHANGED');
    const id = `${term.slice(0, 3)}-${term.slice(3)}`;
    const onclick = $(row).find('a[onclick]').attr('onclick') || '';
    const detail = /^doOpenOtherMark\('([^']*)'\);?$/.exec(onclick);
    const params = detail ? new URLSearchParams(detail[1].replace(/\+/g, '%2B')) : null;
    // Read the observed detail payload; never execute upstream JavaScript or send its URL.
    const sameRow =
      params?.get('STNO')?.toUpperCase() === username.toUpperCase() &&
      params?.get('AYEARSMS') === term &&
      params?.get('COSID') === code;
    const temporary = sameRow ? params?.get('TEMP_SMS_FMARK_DESC')?.trim() : undefined;
    const temporaryScore = temporary && /^\d+(\.\d+)?$/.test(temporary) ? Number(temporary) : null;
    if (temporary && (temporary.length > 40 || (temporaryScore !== null && temporaryScore > 100)))
      throw new ProtocolError('GRADES_CHANGED');
    (grouped[id] ||= []).push({
      code: code || `conduct-${term}`,
      title,
      credits,
      score,
      ...(score === null ? { scoreLabel: value === '+' ? '未公布' : value || '未公布' } : {}),
      ...(temporary
        ? {
            temporaryScore,
            ...(temporaryScore === null
              ? { temporaryScoreLabel: temporary === '+' ? '未公布' : temporary }
              : {}),
          }
        : {}),
      type: conduct ? '操行（不計學分）' : get('選別'),
    });
  }
  const terms = Object.fromEntries(Object.entries(grouped).sort(([a], [b]) => b.localeCompare(a)));
  return { terms, status: Object.keys(terms).length ? 'available' : 'no_records_returned' };
}
export async function loadGradeDetail(
  session: AisSession,
  url: string,
  username: string,
  queryType: string,
  queryValue?: string,
) {
  const fields = new URLSearchParams({
    Mode: 'DETAIL',
    STNO: username.toUpperCase(),
    QUERY_TYPE: queryType,
  });
  if (queryValue) fields.set('QUERY_VALUE', queryValue);
  const shell = await session.page(url, fields);
  requireAuthenticated(shell);
  const $ = load(shell.html);
  if ($('#M_STNO').text().trim().toUpperCase() !== username.toUpperCase())
    throw new ProtocolError('STUDENT_IDENTITY_MISMATCH');
  if (!$('#ReQuery').length) throw new ProtocolError('GRADES_CHANGED');
  const requery = formFields(shell.html);
  requery.set('__EVENTTARGET', 'ReQuery');
  requery.set('__EVENTARGUMENT', '');
  // Browser performs this postback after rendering the initial shell. Full-page response
  // uses the same handler without the ASP.NET AJAX envelope.
  const detail = await session.page(shell.url, requery);
  requireAuthenticated(detail);
  return parseGrades(detail.html, username);
}
export async function queryGrades(session: AisSession, username: string) {
  const entry = await openMenu(session, ['教務系統', '成績系統', '查詢各式成績']);
  const fields = formFields(entry.html);
  fields.set('QUERY_TYPE', 'RB_TYPE_3');
  fields.set('QUERY_BTN1', '查詢');
  const query = await session.page(entry.url, fields);
  requireAuthenticated(query);
  const $ = load(query.html);
  const own = $('#DataGrid td[onclick]')
    .toArray()
    .some(
      (e) =>
        /doEdit1_2\(this,\s*'STNO\|([^']+)'/.exec($(e).attr('onclick') || '')?.[1] ===
        username.toUpperCase(),
    );
  if (!own) throw new ProtocolError('STUDENT_IDENTITY_MISMATCH');
  const scripts = $('script')
    .toArray()
    .map((e) => $(e).text())
    .join('\n');
  const view = /viewpage\s*=\s*['"]([^'"]+)/.exec(scripts)?.[1];
  if (!view) throw new ProtocolError('GRADES_CHANGED');
  return loadGradeDetail(session, aisUrl(view, query.url).href, username, '3');
}
