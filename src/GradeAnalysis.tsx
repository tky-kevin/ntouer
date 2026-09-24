import { SegmentedControl } from './design-system/SelectionControls';
import { Disclosure } from './design-system/Disclosure';
import { usePageState } from './lib/page-state';
import type { Grade } from '../packages/contracts';
import { analyzeGrades, GPA_SOURCE, gradeTrend } from './lib/grades';
import { SectionHeading, EmptyState } from './design-system/components';
export function GradeAnalysis({
  terms,
  term,
  onTerm,
}: {
  terms: Record<string, Grade[]>;
  term: string;
  onTerm: (term: string) => void;
}) {
  const [metric, setMetric] = usePageState<'average' | 'gpa'>(
    'grades.metric',
    'average',
    (v) => v === 'average' || v === 'gpa',
  );
  const [methodOpen, setMethodOpen] = usePageState<boolean>('grades.method', false);
  const trend = gradeTrend(terms),
    total = analyzeGrades(Object.values(terms).flat()),
    current = analyzeGrades(terms[term] || []),
    max = metric === 'gpa' ? 4 : 100;
  const x = (i: number) => 45 + (i * 510) / Math.max(1, trend.length - 1),
    y = (n: number) => 165 - (n / max) * 135;
  return (
    <section className="section-space grade-analysis">
      <SectionHeading
        title="學習軌跡"
        action={
          <SegmentedControl
            label="圖表指標"
            value={metric}
            options={[
              { value: 'average', label: '平均' },
              { value: 'gpa', label: 'GPA' },
            ]}
            onChange={setMetric}
          />
        }
      />
      {trend.some((t) => t[metric] !== null) ? (
        <svg
          key={metric}
          className="grade-chart"
          viewBox="0 0 600 210"
          role="img"
          aria-label={`${metric === 'gpa' ? 'GPA' : '加權平均'}歷年變化，完整數值見下方學期按鈕`}
        >
          {[0, max / 2, max].map((v) => (
            <g key={v}>
              <line x1="40" x2="570" y1={y(v)} y2={y(v)} />
              <text x="28" y={y(v) + 4} textAnchor="end">
                {v}
              </text>
            </g>
          ))}
          {trend.map((p, i) => {
            const value = p[metric],
              previous = trend[i - 1]?.[metric];
            return value === null ? null : (
              <g key={p.term}>
                {i > 0 && previous !== null && previous !== undefined && (
                  <line
                    pathLength="1"
                    className="trend-line"
                    x1={x(i - 1)}
                    y1={y(previous)}
                    x2={x(i)}
                    y2={y(value)}
                  />
                )}
                <circle cx={x(i)} cy={y(value)} r={p.term === term ? 5 : 3} />
                <text x={x(i)} y="194" textAnchor="middle">
                  {p.term}
                </text>
                <title>
                  {p.term}：{value.toFixed(2)}
                </title>
              </g>
            );
          })}
        </svg>
      ) : (
        <EmptyState title="尚無可分析的數值成績" />
      )}
      <div className="grade-trend-values">
        {trend.map((t) => (
          <button
            className="text-button"
            key={t.term}
            aria-pressed={t.term === term}
            onClick={() => onTerm(t.term)}
          >
            {t.term}
            <strong>{t[metric]?.toFixed(2) ?? '未公布'}</strong>
          </button>
        ))}
      </div>
      <div className="analysis-totals">
        <span>
          已取得資料累計 GPA <strong>{total.gpa?.toFixed(2) ?? '—'} / 4.0</strong>
        </span>
        <span>
          計入分析 <strong>{total.credits} 學分</strong>
        </span>
      </div>
      <h3>本學期成績分布</h3>
      <div className="grade-distribution">
        {current.distribution.map((b) => (
          <div key={b.label}>
            <span>{b.label}</span>
            <meter
              min="0"
              max={Math.max(1, current.count)}
              value={b.count}
              aria-label={`${b.label} 分：${b.count} 門`}
            />
            <span>{b.count} 門</span>
          </div>
        ))}
      </div>
      <Disclosure
        title="計算方式與資料範圍"
        className="grade-method"
        open={methodOpen}
        onToggle={(e) => setMethodOpen(e.currentTarget.open)}
      >
        <p>
          採海大 4.0 制，80 分起為 4、70 分起為 3、60 分起為 2、50 分起為 1，其餘為
          0，逐科以學分加權。已公布的不及格數值成績仍計入。
        </p>
        <p>
          暫存、未公布、通過／抵免等非數值及零學分不計入；依已取得資料試算，非正式成績單。本學期尚有{' '}
          {current.pending} 筆非數值或未公布成績。
        </p>
        <a href={GPA_SOURCE} target="_blank" rel="noreferrer">
          海大教務處 GPA 說明
        </a>
      </Disclosure>
    </section>
  );
}
