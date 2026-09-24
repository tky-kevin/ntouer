import { Disclosure } from './design-system/Disclosure';
import { StatusNotice } from './design-system/Feedback';
import type { AcademicSnapshot } from '../packages/contracts';

export function CalendarStatus({ snapshot }: { snapshot: AcademicSnapshot }) {
  const calendar = snapshot.calendar;
  const label =
    snapshot.source === 'demo'
      ? '示範校曆'
      : calendar?.status === 'unavailable'
        ? '校曆目前無法取得'
        : calendar?.delivery === 'verified-copy'
          ? '校曆使用已驗證副本'
          : calendar?.delivery === 'live'
            ? '校曆由校方來源取得'
            : '校曆來源狀態尚未確認';
  return (
    <div className="calendar-source" data-calendar-status>
      {calendar?.status === 'unavailable' && <StatusNotice>校曆目前無法取得。</StatusNotice>}
      {calendar?.delivery === 'verified-copy' && (
        <StatusNotice>使用已核對的校曆副本。</StatusNotice>
      )}
      {!calendar && snapshot.source !== 'demo' && (
        <StatusNotice>尚未取得校曆，未套用停課資訊。</StatusNotice>
      )}
      <Disclosure title="校曆來源">
        <p className="secondary">{label}</p>
        {calendar?.checkedAt && (
          <>
            {' '}
            · 來源檢查時間{' '}
            {new Intl.DateTimeFormat('zh-TW', {
              timeZone: 'Asia/Taipei',
              dateStyle: 'medium',
            }).format(new Date(calendar.checkedAt))}
          </>
        )}
        {calendar?.sourceUrl && (
          <>
            {' '}
            ·{' '}
            <a href={calendar.sourceUrl} target="_blank" rel="noreferrer">
              校方原始公告
            </a>
          </>
        )}
      </Disclosure>
    </div>
  );
}
