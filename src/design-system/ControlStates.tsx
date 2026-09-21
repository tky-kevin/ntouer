import { Check } from 'lucide-react';

export function ControlStates({ onPreview }: { onPreview: () => void }) {
  return (
    <div
      className="control-states"
      aria-label="按鈕狀態示例"
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('button:enabled')) onPreview();
      }}
    >
      <div className="control-state">
        <span>預設</span>
        <button className="button button-primary">主要操作</button>
      </div>
      <div className="control-state">
        <span>滑入</span>
        <button className="button button-primary" data-demo-state="hover">
          主要操作
        </button>
      </div>
      <div className="control-state">
        <span>按下</span>
        <button className="button button-primary" data-demo-state="pressed">
          主要操作
        </button>
      </div>
      <div className="control-state">
        <span>鍵盤焦點</span>
        <button className="button button-primary" data-demo-state="focus">
          主要操作
        </button>
      </div>
      <div className="control-state">
        <span>選中</span>
        <button className="button" aria-pressed="true">
          <Check size={16} />
          已選擇
        </button>
      </div>
      <div className="control-state">
        <span>停用</span>
        <button className="button button-primary" disabled>
          無法操作
        </button>
      </div>
    </div>
  );
}
