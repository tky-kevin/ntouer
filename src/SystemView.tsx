import { ArrowRight } from 'lucide-react';
import { InteractionExamples } from './design-system/InteractionExamples';
import type { AcademicSnapshot } from '../packages/contracts';
import { SystemExamples, SurfaceExamples, MotionSpec } from './design-system/SystemExamples';
import { PalettePicker } from './design-system/PalettePicker';
import { ControlStates } from './design-system/ControlStates';
import { AgendaList, EmptyState, SectionHeading } from './design-system/components';
import type { Theme, CustomPalette } from './design-system/palette';
import { agendaFor, type AgendaItem } from './lib/model';

export function SystemView({
  snapshot,
  today,
  theme,
  custom,
  onTheme,
  onCustom,
  onNotice,
  onSelect,
}: {
  snapshot: AcademicSnapshot;
  today: string;
  theme: Theme;
  custom: CustomPalette;
  onTheme: (theme: Theme) => void;
  onCustom: (palette: CustomPalette) => void;
  onNotice: (message: string) => void;
  onSelect: (item: AgendaItem) => void;
}) {
  const agenda = (date: string) =>
    agendaFor(
      date,
      snapshot.calendarEvents,
      snapshot.courses,
      snapshot.term,
      snapshot.calendar?.excludedDates,
    );
  const dailyItems = agenda(today);
  return (
    <>
      <p className="secondary system-intro">NTOUer / 共用元件與視覺規範</p>
      <SurfaceExamples />
      <InteractionExamples />
      <section className="section-space">
        <SectionHeading title="配色" meta="COLOR" />
        <PalettePicker theme={theme} custom={custom} onSelect={onTheme} onSave={onCustom} />
        <p className="secondary">
          強調色用於按鈕、色塊與進度條；強調文字色維持對比，色塊上的文字另行配對。淺色與深色主題共用同一套元件。
        </p>
        <div className="token-swatches">
          {['canvas', 'surface', 'text', 'muted', 'accent', 'accent-text', 'on-accent', 'line'].map(
            (token) => (
              <div key={token}>
                <i style={{ background: `var(--${token})` }} />
                <code>--{token}</code>
              </div>
            ),
          )}
        </div>
      </section>
      <section className="section-space">
        <SectionHeading title="文字層級" meta="TYPE" />
        <div className="type-spec">
          <div>
            <span className="type-page">頁面標題</span>
            <code>28 / 700</code>
          </div>
          <div>
            <span className="type-section">區塊標題</span>
            <code>22 / 700</code>
          </div>
          <div>
            <span className="item-title">課程與活動標題</span>
            <code>16 / 700</code>
          </div>
          <div>
            <span>內文與操作標籤</span>
            <code>14 / 400</code>
          </div>
          <div>
            <span className="secondary">日期、地點與補充資訊</span>
            <code>12 / 400</code>
          </div>
        </div>
        <div className="type-display-example">
          <strong>56</strong>
          <span className="outline-type">DAYS</span>
        </div>
        <p className="secondary">大數字是資訊強調；描邊只用於裝飾性單位，功能文字保持實心。</p>
      </section>
      <section className="section-space">
        <SectionHeading title="元件與狀態" meta="COMPONENTS" />
        <SystemExamples />
        <ControlStates onPreview={() => onNotice('按鈕狀態示例已回應')} />
        <div className="spec-buttons">
          <button className="button button-primary" onClick={() => onNotice('操作已回應')}>
            主要操作 <ArrowRight size={16} />
          </button>
          <button
            className="button"
            onClick={() =>
              onSelect(
                dailyItems[0] || {
                  id: 'sample',
                  title: '微積分',
                  date: today,
                  start: '09:10',
                  end: '10:00',
                  room: 'MAF201',
                  kind: '課程',
                  description: '設計系統的示範資料。',
                },
              )
            }
          >
            查看詳情
          </button>
          <button className="button" disabled>
            不可操作
          </button>
        </div>
        <AgendaList items={agenda(snapshot.referenceDate).slice(0, 1)} onSelect={onSelect} />
        <EmptyState title="尚無行程">空白狀態保留清楚的下一步。</EmptyState>
      </section>
      <section className="section-space">
        <SectionHeading title="動態" meta="MOTION" />
        <MotionSpec />
        <p className="secondary">色彩與間距使用共用 token；按鈕、標題、行程列與對話框跨頁共用。</p>
      </section>
    </>
  );
}
