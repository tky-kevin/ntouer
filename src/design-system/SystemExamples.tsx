import { useEffect, useState } from 'react';
import { CourseColor } from './CourseColor';
import { motionMilliseconds } from './motion-time';

export function SystemExamples() {
  const [color, setColor] = useState(''),
    [tab, setTab] = useState('home');
  return (
    <div className="system-examples">
      <CourseColor label="課程顏色示例" value={color} onChange={setColor} />
      <div className="field">
        <span>同步進度 · 60%</span>
        <progress aria-label="同步進度示例" value={60} max={100} />
        <span>等候回應</span>
        <progress aria-label="等候回應示例" />
      </div>
      <div>
        <h3>平行四邊形分頁</h3>
        <nav className="bottom-nav navigation-example" data-active={tab} aria-label="分頁互動示例">
          {[
            { id: 'home', label: '首頁' },
            { id: 'grades', label: '成績' },
            { id: 'timetable', label: '課表' },
            { id: 'calendar', label: '行事曆' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-tab ${tab === item.id ? 'active' : ''}`}
              aria-pressed={tab === item.id}
              onClick={() => setTab(item.id)}
            >
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
        <p className="secondary">
          點選切換示例。選中指示、滑入效果與實際底部分頁共用樣式；點擊範圍維持完整矩形。
        </p>
      </div>
      <p className="secondary">
        色塊保留原色；文字使用可讀的配色。勾選框與標籤共用置中對齊，點文字也能切換。
      </p>
    </div>
  );
}

export function MotionSpec() {
  const [durations, setDurations] = useState<number[]>([]);
  useEffect(() => {
    const style = getComputedStyle(document.documentElement);
    setDurations(
      ['press', 'page-enter', 'modal-enter', 'modal-exit'].map((name) =>
        motionMilliseconds(style.getPropertyValue(`--duration-${name}`)),
      ),
    );
  }, []);
  return (
    <p>
      按壓 {durations[0]}ms，頁面進入 {durations[1]}ms；彈窗進場 {durations[2]}ms、退場{' '}
      {durations[3]}ms。保留原生捲動，減少動態設定下立即切換。
    </p>
  );
}
