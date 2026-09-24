import { useEffect, useState } from 'react';
import { CourseColor } from './CourseColor';
import { motionMilliseconds } from './motion-time';
import { Navigation } from './Navigation';
import { Panel, SlantBadge, SignalProgress } from './Surfaces';
import { Modal, ModalPresence, SectionHeading } from './components';

export function SurfaceExamples() {
  const [open, setOpen] = useState(false);
  return (
    <section className="surface-spec">
      <SectionHeading title="斜切與硬影" />
      <p className="secondary">
        斜切標示選取與狀態，純色硬影區分操作層級。文字保持水平，日常資料維持平面編排。
      </p>
      <div className="surface-examples">
        <Panel emphasis="raised" className="surface-feature">
          <div className="surface-example-heading">
            <h3>重點卡片</h3>
            <SlantBadge>元件示例</SlantBadge>
          </div>
          <p>需要你留意的一組內容，以硬邊框與主題色陰影從頁面中分出層次。</p>
          <button className="button button-primary" onClick={() => setOpen(true)}>
            預覽彈出視窗
          </button>
        </Panel>
        <Panel>
          <h3>一般卡片</h3>
          <p className="secondary surface-description">
            用於設定預覽與相關內容分組。細框、表面色、無陰影，不和主要操作爭搶注意力。
          </p>
          <dl className="surface-levels">
            <div>
              <dt>一般內容</dt>
              <dd>平面</dd>
            </div>
            <div>
              <dt>重點卡片</dt>
              <dd>4px 硬影</dd>
            </div>
            <div>
              <dt>彈出視窗</dt>
              <dd>8px 硬影</dd>
            </div>
          </dl>
        </Panel>
      </div>
      <dl className="geometry-tokens">
        <div>
          <dt>選取斜切</dt>
          <dd>
            <code>--slant-cut</code>
            <strong>12px</strong>
          </dd>
        </div>
        <div>
          <dt>結構邊框</dt>
          <dd>
            <code>--border-strong</code>
            <strong>2px</strong>
          </dd>
        </div>
        <div>
          <dt>斜紋進度</dt>
          <dd>
            <code>--signal-height</code>
            <strong>14px</strong>
          </dd>
        </div>
        <div>
          <dt>最小點擊區</dt>
          <dd>
            <code>--control-height</code>
            <strong>44px</strong>
          </dd>
        </div>
      </dl>
      <ModalPresence>
        {open && (
          <Modal title="彈出視窗示例" onClose={() => setOpen(false)}>
            <p>主題色標題帶、清楚的硬邊框，以及向右下偏移的純色陰影。</p>
            <p className="secondary">
              長內容在內部捲動，標題與關閉按鈕持續可見。可用 Escape 關閉，焦點回到原本的按鈕。
            </p>
            <div className="spec-buttons">
              <button className="button button-primary" onClick={() => setOpen(false)}>
                完成示例
              </button>
              <button className="button" onClick={() => setOpen(false)}>
                取消
              </button>
            </div>
          </Modal>
        )}
      </ModalPresence>
    </section>
  );
}

export function SystemExamples() {
  const [color, setColor] = useState(''),
    [tab, setTab] = useState('home');
  return (
    <div className="system-examples">
      <CourseColor label="課程顏色示例" value={color} onChange={setColor} />
      <div className="field">
        <span>同步進度 · 60%</span>
        <SignalProgress label="同步進度示例" value={60} />
        <span>等候回應</span>
        <SignalProgress label="等候回應示例" />
      </div>
      <div>
        <h3>平行四邊形分頁</h3>
        <Navigation value={tab} onChange={setTab} inline />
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
