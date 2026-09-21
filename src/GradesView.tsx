import { useEffect } from 'react';
import type { AcademicSnapshot } from '../packages/contracts';
import { EmptyState, AuthRequired, SectionHeading } from './design-system/components';
import { GradeAnalysis } from './GradeAnalysis';
import { analyzeGrades } from './lib/grades';
import { gradeSummary } from './lib/model';
import { usePageState, validTerm } from './lib/page-state';

export function GradesView({
  snapshot,
  authenticated,
  onLogin,
}: {
  snapshot: AcademicSnapshot;
  authenticated: boolean;
  onLogin: () => void;
}) {
  const { gradeTerms } = snapshot;
  const demo = snapshot.source === 'demo';
  const [term, setTerm] = usePageState('grades.term', Object.keys(gradeTerms)[0] || '', validTerm);
  useEffect(() => {
    if (Object.keys(gradeTerms).length && !gradeTerms[term])
      setTerm(Object.keys(gradeTerms)[0] || '');
  }, [gradeTerms, term]);
  const semesterGrades = gradeTerms[term] || [];
  const summary = gradeSummary(semesterGrades);
  return Object.keys(gradeTerms).length ? (
    <>
      <section>
        <SectionHeading
          title="學期概況"
          action={
            <select aria-label="成績學期" value={term} onChange={(e) => setTerm(e.target.value)}>
              {Object.keys(gradeTerms).map((id) => (
                <option key={id} value={id}>
                  {id} 學期
                </option>
              ))}
            </select>
          }
        />
        <div className="grade-summary compact-summary">
          <div>
            <span className="secondary">GPA · 4.0 制</span>
            <strong>{analyzeGrades(semesterGrades).gpa?.toFixed(2) ?? '—'}</strong>
          </div>
          <div>
            <span className="secondary">學分加權平均</span>
            <strong>
              {summary.average}
              <small>分</small>
            </strong>
          </div>
          <div>
            <span className="secondary">修課學分</span>
            <strong>{summary.credits}</strong>
          </div>
          <div>
            <span className="secondary">已公布數值學分</span>
            <strong>{analyzeGrades(semesterGrades).credits}</strong>
          </div>
        </div>
      </section>
      <section className="section-space">
        <SectionHeading title="課程成績" meta={`${semesterGrades.length} 筆`} />
        <div className="grade-table-wrap">
          <table className="grade-table">
            <colgroup>
              <col />
              <col className="credits-column" />
              <col className="score-column" />
              <col className="score-column" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">課程</th>
                <th scope="col">學分</th>
                <th scope="col">暫存</th>
                <th scope="col">成績</th>
              </tr>
            </thead>
            <tbody>
              {semesterGrades.map((row) => (
                <tr key={row.code || row.title}>
                  <th scope="row">
                    {row.title}
                    <span className="secondary">{row.type}</span>
                  </th>
                  <td>{row.credits}</td>
                  <td className="temporary-grade">
                    {row.temporaryScore ?? row.temporaryScoreLabel ?? '—'}
                  </td>
                  <td className={`grade-score${row.score === null ? ' grade-status' : ''}`}>
                    {row.score ?? row.scoreLabel?.replace(/（\+）/g, '') ?? '未公布'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p className="footnote">
        {demo
          ? '示範成績 · 平均以本表學分加權計算，非正式成績單。'
          : snapshot.gradesStatus === 'no_records_returned'
            ? '本次查詢未回傳成績；以下保留上次保存的資料，請至原系統確認。'
            : snapshot.gradesStatus === 'unavailable'
              ? '本次無法取得成績；以下保留上次保存的資料，請至原系統確認。'
              : '暫存成績可能調整，不計入平均；平均僅計入已公布的數值成績。'}
      </p>
      <GradeAnalysis terms={gradeTerms} term={term} onTerm={setTerm} />
    </>
  ) : (
    <EmptyState title="尚未取得成績">
      {!authenticated ? (
        <AuthRequired onLogin={onLogin} />
      ) : snapshot.gradesStatus === 'no_records_returned' ? (
        '教務系統未回傳成績列，請至原系統確認。'
      ) : (
        '同步完成後顯示成績。'
      )}
    </EmptyState>
  );
}
