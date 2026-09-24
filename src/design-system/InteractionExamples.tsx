import { useState } from 'react';
import { SegmentedControl, FilterChip } from './SelectionControls';
import { FormField } from './FormField';
import { StatusNotice, Skeleton, ActionToast } from './Feedback';
import { Disclosure } from './Disclosure';
import { ActionMenu } from './ActionMenu';
import { SectionHeading } from './components';

export function InteractionExamples() {
  const [mode, setMode] = useState('week');
  const [selected, setSelected] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  return (
    <section className="section-space">
      <SectionHeading title="日常操作元件" />
      <Disclosure title="切換與篩選" open>
        <SegmentedControl
          label="檢視示例"
          value={mode}
          options={[
            { value: 'week', label: '週' },
            { value: 'month', label: '月' },
          ]}
          onChange={setMode}
        />
        <FilterChip label="個人活動示例" checked={selected} onChange={setSelected} />
      </Disclosure>
      <Disclosure title="表單與錯誤提示">
        <form
          className="event-form"
          onSubmit={(e) => {
            e.preventDefault();
            const title = new FormData(e.currentTarget).get('example-title');
            setError(String(title || '').trim() ? '' : '請填寫活動名稱。');
          }}
        >
          <FormField label="活動名稱示例" error={error}>
            <input name="example-title" onInput={() => setError('')} />
          </FormField>
          <button className="button" type="submit">
            檢查示例
          </button>
        </form>
      </Disclosure>
      <Disclosure title="狀態與載入">
        <StatusNotice>離線示例：仍可查看已保存的資料。</StatusNotice>
        <div role="status" className="skeleton-example">
          <span className="secondary">載入行程示例</span>
          <Skeleton />
        </div>
      </Disclosure>
      <Disclosure title="選單與操作回饋">
        <ActionMenu
          label="示例操作"
          items={[
            { label: '顯示提示', onSelect: () => setMessage('提示示例已顯示') },
            {
              label: '清除示例選取',
              onSelect: () => {
                setSelected(false);
                setMessage('示例選取已清除');
              },
            },
          ]}
        />
        <ActionToast
          message={message}
          onDismiss={() => setMessage('')}
          action={
            message === '示例選取已清除'
              ? {
                  label: '復原',
                  onClick: () => {
                    setSelected(true);
                    setMessage('示例選取已復原');
                  },
                }
              : undefined
          }
        />
      </Disclosure>
    </section>
  );
}
