import { useEffect, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, BookOpen, CalendarDays, Check, ChevronLeft, ChevronRight, Home, LayoutGrid, Palette, Plus, Settings2 } from 'lucide-react';
import type { AcademicSnapshot } from '../packages/contracts/index';
import { platform } from './platform';
import { agendaFor, dateKey, daysUntil, gradeSummary, monthCells, parseDate, shiftDate, shiftMonth, weekStart, type AgendaItem } from './lib/model';
import { AgendaList, EmptyState, Modal, ModalPresence, SectionHeading } from './design-system/components';

import { customTokens, defaultCustom, readCustom, themes, type Theme, type CustomPalette } from './design-system/palette';
import { PalettePicker } from './design-system/PalettePicker';
import { FilledNavIcon } from './design-system/FilledNavIcon';
import { ControlStates } from './design-system/ControlStates';
type View = 'home' | 'grades' | 'timetable' | 'calendar' | 'system';
const navigation = [{ id: 'home', label: '首頁', icon: Home }, { id: 'grades', label: '成績', icon: BookOpen }, { id: 'timetable', label: '課表', icon: LayoutGrid }, { id: 'calendar', label: '行事曆', icon: CalendarDays }] as const;
const shortcuts = [{ id: 'grades', label: '成績' }, { id: 'timetable', label: '課表' }, { id: 'calendar', label: '行事曆' }, { id: 'settings', label: '外觀設定' }, { id: 'system', label: '設計系統' }] as const;
type Shortcut = typeof shortcuts[number]['id'];
function savedPreferences(): { theme: Theme; custom: CustomPalette; countdowns: string[]; primary: string; shortcuts: Shortcut[] } {
  try { const s = JSON.parse(platform.preferences.get('ntouer.preferences.v1') || '{}'); return { theme: s.theme === 'custom' || themes.some(t => t.id === s.theme) ? s.theme : 'harbor', custom: readCustom(s.custom), countdowns: Array.isArray(s.countdowns) ? [...new Set<string>(s.countdowns.filter((id: unknown) => typeof id === 'string' && id.length < 100))] : ['midterm','add-drop'], primary: typeof s.primary === 'string' ? s.primary : 'midterm', shortcuts: Array.isArray(s.shortcuts) ? [...new Set<Shortcut>(s.shortcuts.filter((id: unknown) => shortcuts.some(s => s.id === id)))].slice(0, 4) : ['grades', 'timetable', 'calendar'] }; }
  catch { return { theme: 'harbor', custom: {...defaultCustom}, countdowns: ['midterm','add-drop'], primary: 'midterm', shortcuts: ['grades', 'timetable', 'calendar'] }; }
}
const initialPrefs = savedPreferences();
const dateLabel = (value: string) => new Intl.DateTimeFormat('zh-TW', { month: 'long', day: 'numeric', weekday: 'long' }).format(parseDate(value));

export function App({ snapshot, onLogout, onRefresh, syncing, syncError }: { snapshot: AcademicSnapshot; onLogout: () => Promise<void>; onRefresh: () => void; syncing: boolean; syncError: string }) {
  const { calendarEvents, courses, gradeTerms, referenceDate: DEMO_TODAY } = snapshot;
  const demo = snapshot.source === 'demo';
  const slots = snapshot.scheduleSlots || Array.from({ length: 9 }, (_, i) => ({ label: String(i + 1), start: String(i + 8).padStart(2,'0') + ':10', end: String(i + 9).padStart(2,'0') + ':00' }));
  const dayCount = demo ? 5 : 7;
  const uniqueCourses = snapshot.enrolledCourses ?? [...new Map(courses.map(c => [c.code || c.id, c])).values()];
  const agenda = (date: string, events: typeof calendarEvents) => agendaFor(date, events, courses, snapshot.term, snapshot.calendar?.excludedDates);
  const [view, setView] = useState<View>('home');
  const [theme, setTheme] = useState<Theme>(initialPrefs.theme);
  const [custom, setCustom] = useState<CustomPalette>(initialPrefs.custom);
  const saveCustom = (palette: CustomPalette) => {setCustom(palette);setTheme('custom');setNotice('已套用自訂配色');};
  const [today, setToday] = useState(DEMO_TODAY);
  const [events, setEvents] = useState(calendarEvents);
  useEffect(() => { setEvents(previous => [...calendarEvents, ...previous.filter(e => e.category === '個人')]); }, [calendarEvents]);
  useEffect(() => { setToday(DEMO_TODAY); }, [DEMO_TODAY]);
  const [selectedDate, setSelectedDate] = useState(DEMO_TODAY);
  const [month, setMonth] = useState(DEMO_TODAY.slice(0, 7));
  const [week, setWeek] = useState(weekStart(DEMO_TODAY));
  const [term, setTerm] = useState(Object.keys(gradeTerms)[0] || '');
  useEffect(() => { if (!gradeTerms[term]) setTerm(Object.keys(gradeTerms)[0] || ''); }, [gradeTerms, term]);
  const [filter, setFilter] = useState('全部');
  const [countdownId, setCountdownId] = useState(initialPrefs.primary);
  const [countdownIds,setCountdownIds]=useState(initialPrefs.countdowns.some(id => calendarEvents.some(e => e.id === id)) ? initialPrefs.countdowns : calendarEvents.filter(e => e.date >= DEMO_TODAY).slice(0,2).map(e => e.id));
  const [draftCountdowns,setDraftCountdowns]=useState<string[]>([]);
  const [draftPrimary,setDraftPrimary]=useState('');
  function editCountdowns(){setDraftCountdowns(visibleCountdowns.map(e=>e.id));setDraftPrimary(countdown?.id||'');setDialog('countdown');}
  const [selectedShortcuts, setSelectedShortcuts] = useState<Shortcut[]>(initialPrefs.shortcuts);
  const [draftShortcuts, setDraftShortcuts] = useState<Shortcut[]>(initialPrefs.shortcuts);
  const [dialog, setDialog] = useState<'settings' | 'shortcuts' | 'countdown' | 'new-event' | null>(null);
  const [detail, setDetail] = useState<AgendaItem | null>(null);
  const [notice, setNotice] = useState('');
  const [storageFailed, setStorageFailed] = useState(false);
  const dailyItems = agenda(today, events);
  const upcoming = events.filter(e => e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const visibleCountdowns=upcoming.filter(e=>countdownIds.includes(e.id));
  const countdown = visibleCountdowns.find(e => e.id === countdownId) ?? visibleCountdowns[0];
  const selectedItems = agenda(selectedDate, events).filter(i => filter === '全部' || (filter === '課程' ? i.kind === '課程' : i.kind !== '課程'));
  const semesterGrades = gradeTerms[term] || [];
  const summary = gradeSummary(semesterGrades);
  useEffect(() => { const root=document.documentElement; root.dataset.theme = theme; for(const [key,value] of Object.entries(customTokens(custom))) {const property=key==='color-scheme'?key:`--${key}`;if(theme==='custom')root.style.setProperty(property,value);else root.style.removeProperty(property);} document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim()); }, [theme, custom]);
  useEffect(() => { try { platform.preferences.set('ntouer.preferences.v1', JSON.stringify({ theme, custom, countdowns: countdownIds, primary: countdownId, shortcuts: selectedShortcuts })); setStorageFailed(false); } catch { setStorageFailed(true); } }, [theme, custom, countdownIds, countdownId, selectedShortcuts]);
  useEffect(() => { if (!notice) return; const id = window.setTimeout(() => setNotice(''), 2600); return () => clearTimeout(id); }, [notice]);
  function go(next: View) { setView(next); setDialog(null); setDetail(null); window.scrollTo({ top: 0, behavior: 'instant' }); }
  function chooseDay(day: string) { setSelectedDate(day); setMonth(day.slice(0, 7)); }
  function editShortcuts() { setDraftShortcuts([...selectedShortcuts]); setDialog('shortcuts'); }
  function changeDemoDate(day: string) { if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '2026-01-01' || day > '2027-12-31') return; setToday(day); chooseDay(day); setWeek(weekStart(day)); }
  function addEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const title = String(form.get('title')).trim(), room = String(form.get('room')).trim();
    if (!title) { (event.currentTarget.elements.namedItem('title') as HTMLInputElement).focus(); return; }
    const date = String(form.get('date')), start = String(form.get('start'));
    setEvents(previous => [...previous, { id: `personal-${crypto.randomUUID()}`, title, date, start, end: '', room: room || '未設定地點', category: '個人', description: '本次預覽新增的個人活動，重新整理後會清除。' }]);
    chooseDay(date); setFilter('全部'); setDialog(null); setNotice('已加入行事曆');
  }
  function moveShortcut(index: number, offset: number) { setDraftShortcuts(previous => { const copy = [...previous]; [copy[index], copy[index + offset]] = [copy[index + offset], copy[index]]; return copy; }); }
  const pageTitle = view === 'home' ? '海大人' : view === 'system' ? '設計系統' : navigation.find(n => n.id === view)!.label;
  return <>
    <a href="#main" className="skip-link">跳至內容</a>
    <div className="app-shell">
      <header className="app-header"><div className="title-group">{view === 'system' && <button className="icon-button" onClick={() => go('home')} aria-label="回首頁"><ArrowLeft size={22}/></button>}<h1>{pageTitle}</h1><span className="demo-badge">{demo ? "模擬資料" : "教務資料"}</span></div><button className="icon-button" aria-label="開啟設定" onClick={() => setDialog('settings')}><Settings2 size={22} strokeWidth={1.5}/></button></header>
      <main id="main" key={view} className="page-content">{!demo && <section className="sync-status" aria-label="資料同步"><div><p className="secondary">{snapshot.syncedAt ? `上次同步 ${new Date(snapshot.syncedAt).toLocaleString('zh-TW', {timeZone:'Asia/Taipei',hour12:false})}` : '同步時間未知'} · 台北時間</p>{syncError && <p role="alert" className="error-note">{syncError} 目前保留上次資料。</p>}<p className="footnote">{snapshot.calendar?.status === 'available' ? <a href={snapshot.calendar.sourceUrl} target="_blank" rel="noreferrer">{snapshot.calendar.delivery === 'verified-copy' ? `校曆核對副本（${snapshot.calendar.checkedAt?.slice(0,10)}）` : '校方行事曆來源'}</a> : '校曆未取得，請至校方網站確認停課日。'}</p></div><button className="button" onClick={onRefresh} disabled={syncing}>{syncing ? '同步中…' : '更新資料'}</button></section>}
        {view === 'home' && <>
          <div className="date-line"><span>{dateLabel(today)}</span><span className="data-label">{snapshot.term.id} 學期</span></div>
          <div className="home-layout"><section className="countdown-section" aria-label="重要日期倒數"><SectionHeading title="倒數" action={<button className="text-button" onClick={editCountdowns}>管理 <ArrowUpRight size={15}/></button>}/>
            <div className="countdown-body"><div className="constellation" aria-hidden="true"><svg viewBox="0 0 400 300"><path d="M40 100 120 36 218 100 330 52M120 36 150 176 218 100 290 245 370 180M40 100 90 245 150 176"/>{[[40,100],[120,36],[218,100],[330,52],[150,176],[290,245],[370,180],[90,245]].map(([x,y],i) => <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 2 : 1.4}/>)}</svg></div>
              {countdown ? <><p className="countdown-name">距離{countdown.title}</p><div className="countdown-number"><span>{daysUntil(today, countdown.date) === 0 ? '00' : daysUntil(today, countdown.date)}</span><span className="outline-type">DAYS</span></div><div className="countdown-foot"><span className="data-label">{countdown.date.replaceAll('-', '.')}</span><span>{daysUntil(today, countdown.date) === 0 ? '就是今天' : '把重要的日子，放在心上。'}</span></div></> : <EmptyState title="尚未選擇未來倒數">點選「管理」選擇顯示項目，或到行事曆新增活動。</EmptyState>}
            </div>
            {visibleCountdowns.length > 1 && <div className="secondary-countdowns" aria-label="其他倒數">{visibleCountdowns.filter(e=>e.id!==countdown?.id).map(e=><button className="secondary-countdown" key={e.id} onClick={()=>{chooseDay(e.date);go('calendar');}} aria-label={`${e.title}，剩餘 ${daysUntil(today,e.date)} 天，查看行事曆`}><span>{e.title}</span><strong>{daysUntil(today,e.date)}<small>天</small></strong><small>{e.date.slice(5).replace('-',' / ')}</small></button>)}</div>}
          </section>
          <section className="today-section"><SectionHeading title="今日行程" meta={`${String(dailyItems.length).padStart(2,'0')} 項`} action={<button className="text-button" onClick={() => { chooseDay(today); go('calendar'); }} aria-label="查看完整行事曆"><ArrowUpRight size={18}/></button>}/><AgendaList items={dailyItems} onSelect={setDetail}/></section>
          <section className="shortcuts-section"><SectionHeading title="常用功能" action={<button className="text-button" onClick={editShortcuts}>編輯</button>}/><div className="shortcut-grid">{selectedShortcuts.map((id, index) => <button key={id} className={`shortcut ${index === 0 ? 'shortcut-primary' : ''}`} onClick={() => id === 'settings' ? setDialog('settings') : go(id)}><span>{shortcuts.find(s => s.id === id)!.label}</span><ArrowUpRight size={18}/></button>)}{selectedShortcuts.length < 4 && <button className="shortcut shortcut-add" onClick={editShortcuts} aria-label="新增常用功能"><Plus size={22}/></button>}</div></section></div>
          <p className="footnote">{demo ? "日期、課程與活動皆為示範資料" : snapshot.calendar?.status === 'available' ? '依校方上課週次與公告停課日推算；臨時異動及教師另訂日期請依通知。' : '尚未取得校曆，未套用停課資訊。'}</p>
        </>}

        {view === 'grades' && (Object.keys(gradeTerms).length ? <>
          <div className="page-toolbar"><p className="secondary">每一份努力，都有累積。</p><label className="select-label">學期<select aria-label="成績學期" value={term} onChange={e => setTerm(e.target.value as typeof term)}>{Object.keys(gradeTerms).map(id => <option key={id} value={id}>{id} 學期</option>)}</select></label></div>
          <section><SectionHeading title="學期概況" meta={term}/><div className="grade-summary"><div><span className="secondary">學分加權平均</span><strong>{summary.average}<small>分</small></strong></div><div><span className="secondary">{demo ? "取得學分" : "修課學分"}</span><strong>{demo ? summary.earned : summary.credits}{demo && <small>/ {summary.credits}</small>}</strong></div></div></section>
          <section className="section-space"><SectionHeading title="課程成績" meta={`${semesterGrades.length} 筆`}/><div className="grade-table-wrap"><table className="grade-table"><thead><tr><th scope="col">課程</th><th scope="col">學分</th><th scope="col">成績</th></tr></thead><tbody>{semesterGrades.map(row => <tr key={row.code || row.title}><th scope="row">{row.title}<span className="secondary">{row.type}</span></th><td>{row.credits}</td><td className={`grade-score${row.score === null ? " grade-status" : ""}`}>{row.score ?? row.scoreLabel ?? "未公布"}</td></tr>)}</tbody></table></div></section><p className="footnote">{demo ? "示範成績 · 平均以本表學分加權計算，非正式成績單。" : snapshot.gradesStatus === "no_records_returned" ? "教務查詢尚未回傳成績列，請至原系統確認。" : snapshot.gradesStatus === "unavailable" ? "目前無法解析成績，請至原系統確認。" : "+ 表示尚未公布；平均僅計入數值成績，非正式成績單或畢業學分認定。"}</p>
        </> : <EmptyState title="尚未取得成績">{snapshot.gradesStatus === 'no_records_returned' ? '教務系統未回傳成績列，請至原系統確認。' : '目前無法解析教務成績，請至原系統確認。'}</EmptyState>)}

        {view === 'timetable' && <>
          <div className="page-toolbar"><span className="secondary">{snapshot.term.id} 學期</span><button className="text-button" onClick={() => setWeek(weekStart(today))}>回本週</button></div>
          <section><SectionHeading title="每週課表" action={<div className="date-controls"><button className="icon-button" aria-label="上一週" onClick={() => setWeek(shiftDate(week, -7))}><ChevronLeft size={20}/></button><span className="data-label">{week.slice(5).replace('-', '/')} — {shiftDate(week, 6).slice(5).replace('-', '/')}</span><button className="icon-button" aria-label="下一週" onClick={() => setWeek(shiftDate(week, 7))}><ChevronRight size={20}/></button></div>}/>
          <div className="timetable" aria-label="每週課表"><div className="week-grid" style={{ gridTemplateColumns: `44px repeat(${dayCount}, minmax(58px, 1fr))`, gridTemplateRows: `60px repeat(${slots.length}, 66px)` }}><div className="grid-corner">節次</div>{Array.from({ length: dayCount }, (_, i) => <div className={`week-label ${shiftDate(week,i) === today ? 'is-today' : ''}`} key={i}><span>{['一','二','三','四','五','六','日'][i]}</span><strong>{parseDate(shiftDate(week,i)).getDate()}</strong></div>)}{slots.map((slot, i) => <div key={`time-${i}`} className="time-label" style={{ gridColumn: 1, gridRow: i + 2 }}><span>{slot.label}</span><small>{slot.start}</small></div>)}{Array.from({ length: dayCount * slots.length }, (_, i) => <div key={`cell-${i}`} className="timetable-cell" style={{ gridColumn: i % dayCount + 2, gridRow: Math.floor(i/dayCount) + 2 }}/>) }
          {Array.from({ length: dayCount }, (_, i) => agenda(shiftDate(week, i), []).map(item => <button className="course-block" key={item.id} style={{ gridColumn: i + 2, gridRow: `${slots.findIndex(slot => slot.start === item.start) + 2} / span ${demo ? Math.max(1, Number(item.end.slice(0,2)) - Number(item.start.slice(0,2))) : 1}` }} onClick={() => setDetail(item)} aria-label={`${item.title} ${item.start} ${item.room}`}><strong>{item.title}</strong><span>{item.room}</span></button>))}</div></div><p className="footnote">點選課程查看詳情</p></section>
          {snapshot.timetable?.status === 'partial' && <p className="footnote" role="status">已略過 {snapshot.timetable.ignoredCells} 個無法對應選課清單的課表格子。修課清單仍完整保留；請至教務系統確認上課時間。</p>}<section className="section-space"><SectionHeading title="本學期課程" meta={`${uniqueCourses.length} 門課`}/><div className="course-index">{uniqueCourses.map(c => <div key={c.id}><span>{c.title}</span><span className="secondary">{c.credits} 學分</span></div>)}</div></section>
        </>}

        {view === 'calendar' && <>
          <div className="page-toolbar"><span className="secondary">課程和活動，都在這裡。</span><button className="button button-primary compact" onClick={() => setDialog('new-event')}><Plus size={16}/>新增活動</button></div>
          <div className="calendar-layout"><section><SectionHeading title={`${Number(month.slice(5))}月`} meta={month.slice(0,4)} action={<div className="date-controls"><button className="icon-button" aria-label="上一個月" onClick={() => { const m = shiftMonth(month,-1); setMonth(m); setSelectedDate(`${m}-01`); }}><ChevronLeft size={20}/></button><button className="text-button" onClick={() => chooseDay(today)}>今天</button><button className="icon-button" aria-label="下一個月" onClick={() => { const m = shiftMonth(month,1); setMonth(m); setSelectedDate(`${m}-01`); }}><ChevronRight size={20}/></button></div>}/>
          <div className="month-grid">{['一','二','三','四','五','六','日'].map(d => <span className="weekday" key={d}>{d}</span>)}{monthCells(month).map((day,index) => day ? <button key={day} className={`calendar-day ${selectedDate === day ? 'selected' : ''} ${day === today ? 'today' : ''}`} aria-label={`${day}${day === today ? ' 今天' : ''}${events.some(e => e.date <= day && (e.endDate || e.date) >= day) ? ' 有活動' : ''}`} aria-pressed={selectedDate === day} onClick={() => setSelectedDate(day)}><span>{Number(day.slice(-2))}</span>{events.some(e => e.date <= day && (e.endDate || e.date) >= day) && <i/>}</button> : <span key={`blank-${index}`}/>)}</div><div className="calendar-legend"><span><i/> 有活動</span><span className="secondary">選取日期查看當日課程</span></div></section>
          <section><SectionHeading title="當日行程" meta={selectedDate.slice(5).replace('-', '/')}/><p className="secondary selected-date">{dateLabel(selectedDate)}</p><div className="segmented" aria-label="行程類型">{['全部','課程','活動'].map(f => <button key={f} aria-pressed={filter === f} className={filter === f ? 'selected' : ''} onClick={() => setFilter(f)}>{f}</button>)}</div><AgendaList items={selectedItems} onSelect={setDetail}/></section></div>
        </>}

        {view === 'system' && <>
          <p className="secondary system-intro">NTOUer / 視覺規範 0.1</p>
          <section><SectionHeading title="配色" meta="COLOR"/><PalettePicker theme={theme} custom={custom} onSelect={setTheme} onSave={saveCustom}/><div className="token-swatches">{['canvas','surface','text','muted','accent','line'].map(token => <div key={token}><i style={{ background: `var(--${token})` }}/><code>--{token}</code></div>)}</div></section>
          <section className="section-space"><SectionHeading title="文字層級" meta="TYPE"/><div className="type-spec"><div><span className="type-page">頁面標題</span><code>28 / 700</code></div><div><span className="type-section">區塊標題</span><code>22 / 700</code></div><div><span className="item-title">課程與活動標題</span><code>16 / 700</code></div><div><span>內文與操作標籤</span><code>14 / 400</code></div><div><span className="secondary">日期、地點與補充資訊</span><code>12 / 400</code></div></div><div className="type-display-example"><strong>56</strong><span className="outline-type">DAYS</span></div><p className="secondary">大數字是資訊強調；描邊只用於裝飾性單位，功能文字保持實心。</p></section>
          <section className="section-space"><SectionHeading title="元件與狀態" meta="COMPONENTS"/><ControlStates onPreview={()=>setNotice('按鈕狀態示例已回應')}/><div className="spec-buttons"><button className="button button-primary" onClick={() => setNotice('操作已回應')}>主要操作 <ArrowRight size={16}/></button><button className="button" onClick={() => setDetail(dailyItems[0] || { id:'sample',title:'微積分', date:today, start:'09:10',end:'10:00',room:'MAF201',kind:'課程',description:'設計系統的示範資料。' })}>查看詳情</button><button className="button" disabled>不可操作</button></div><AgendaList items={agenda(DEMO_TODAY, calendarEvents).slice(0,1)} onSelect={setDetail}/><EmptyState title="尚無行程">空白狀態保留清楚的下一步。</EmptyState></section>
          <section className="section-space"><SectionHeading title="動態" meta="MOTION"/><p>按壓 120ms，頁面進入 220ms；直角彈窗進場 260ms、退場 160ms。保留原生捲動，減少動態設定下立即切換。</p><p className="secondary">色彩與間距使用共用 token；按鈕、標題、行程列與對話框跨頁共用。</p></section>
        </>}
      </main>
      <nav className="bottom-nav" aria-label="主要分頁">{navigation.map(n => <button key={n.id} className={view === n.id ? 'active' : ''} aria-current={view === n.id ? 'page' : undefined} onClick={() => go(n.id)}>{view === n.id ? <FilledNavIcon name={n.id}/> : <n.icon size={21} strokeWidth={1.5}/>}<span>{n.label}</span></button>)}</nav>
    </div>
    <div className={`toast ${notice ? 'visible' : ''}`} role="status">{notice && <><Check size={16}/>{notice}</>}</div>
    <ModalPresence>{dialog === 'settings' && <Modal title="設定" onClose={() => setDialog(null)}><p className="secondary">外觀與預覽</p><h3 className="modal-subheading">調色盤</h3><PalettePicker theme={theme} custom={custom} onSelect={setTheme} onSave={saveCustom}/><h3 className="modal-subheading">{demo ? "示範日期" : "行程日期"}</h3><label className="field">切換日期探索行程<input type="date" aria-label="示範日期" value={today} min="2026-01-01" max="2027-12-31" onChange={e => changeDemoDate(e.target.value)}/></label><p className="secondary">{demo ? "目前為模擬模式，未連接教務系統。" : "已連接教務系統。"} {snapshot.calendar?.status === 'available' ? '已套用校方上課週次與公告停課日；臨時異動請依通知。' : '課程依週次重複，尚未套用校曆。'}</p><button className="button full-width" onClick={() => go('system')}><Palette size={18}/>查看設計系統<ArrowUpRight size={16}/></button>{storageFailed && <p className="error-note">瀏覽器無法保存設定，本次操作仍可使用。</p>}<button className="button full-width" onClick={() => { void onLogout(); }}>{demo ? "返回登入" : "登出"}</button><p className="footnote">外觀、倒數選擇及常用入口儲存於此瀏覽器；活動與示範日期於重新整理後重設。</p></Modal>}</ModalPresence>
    <ModalPresence>{dialog === 'shortcuts' && <Modal title="自訂常用功能" onClose={() => setDialog(null)}><p className="secondary">選擇最多 4 個入口，再調整顯示順序。</p><div className="shortcut-choices">{shortcuts.map(s => <label key={s.id}><input type="checkbox" checked={draftShortcuts.includes(s.id)} disabled={!draftShortcuts.includes(s.id) && draftShortcuts.length >= 4} onChange={e => setDraftShortcuts(prev => e.target.checked ? [...prev,s.id] : prev.filter(id => id !== s.id))}/>{s.label}</label>)}</div><div className="reorder-list">{draftShortcuts.map((id,index) => <div key={id}><span className="data-label">0{index+1}</span><span>{shortcuts.find(s => s.id === id)!.label}</span><button className="icon-button" aria-label={`上移${shortcuts.find(s => s.id === id)!.label}`} disabled={index === 0} onClick={() => moveShortcut(index,-1)}><ArrowUp size={18}/></button><button className="icon-button" aria-label={`下移${shortcuts.find(s => s.id === id)!.label}`} disabled={index === draftShortcuts.length-1} onClick={() => moveShortcut(index,1)}><ArrowDown size={18}/></button></div>)}</div><button className="button button-primary full-width" onClick={() => { setSelectedShortcuts(draftShortcuts); setDialog(null); setNotice('常用功能已更新'); }}>儲存變更</button></Modal>}</ModalPresence>
    <ModalPresence>{dialog === 'countdown' && <Modal title="管理倒數" onClose={() => setDialog(null)}><p className="secondary">勾選首頁要顯示的日期，並選一個主要倒數。其他項目依日期排列，過期後自動隱藏。</p>{upcoming.length ? <div className="countdown-choices">{upcoming.map(e=><div className="countdown-choice" key={e.id}><label><input type="checkbox" checked={draftCountdowns.includes(e.id)} onChange={event=>{const ids=event.target.checked?[...draftCountdowns,e.id]:draftCountdowns.filter(id=>id!==e.id);setDraftCountdowns(ids);if(!ids.includes(draftPrimary))setDraftPrimary(ids[0]||'');}}/><span>{e.title}<small>{e.date} · {daysUntil(today,e.date)} 天</small></span></label><button className="text-button" disabled={!draftCountdowns.includes(e.id)} aria-label={`設為主要倒數：${e.title}`} aria-pressed={(draftCountdowns.includes(draftPrimary)?draftPrimary:draftCountdowns[0])===e.id} onClick={()=>setDraftPrimary(e.id)}>{(draftCountdowns.includes(draftPrimary)?draftPrimary:draftCountdowns[0])===e.id?<><Check size={14}/>主要</>:'設為主要'}</button></div>)}</div> : <EmptyState title="目前沒有未來活動">到行事曆新增活動後即可選取。</EmptyState>}<button className="button button-primary full-width" onClick={()=>{const ids=draftCountdowns.filter(id=>upcoming.some(e=>e.id===id));setCountdownIds(ids);setCountdownId(ids.includes(draftPrimary)?draftPrimary:ids[0]||'');setDialog(null);setNotice('倒數已更新');}}>儲存倒數</button></Modal>}</ModalPresence>
    <ModalPresence>{dialog === 'new-event' && <Modal title="新增活動" onClose={() => setDialog(null)}><form onSubmit={addEvent} className="event-form"><label className="field">活動名稱<input name="title" required maxLength={50} placeholder="例如：期中讀書會"/></label><div className="form-pair"><label className="field">日期<input name="date" type="date" defaultValue={selectedDate} min="2026-01-01" max="2027-12-31" required/></label><label className="field">開始時間<input name="start" type="time"/></label></div><label className="field">地點<input name="room" maxLength={50} placeholder="例如：圖書館 2F"/></label><p className="secondary">未填時間將顯示為全天。活動僅保留於本次預覽。</p><button className="button button-primary full-width" type="submit">加入行事曆 <Plus size={18}/></button></form></Modal>}</ModalPresence>
    <ModalPresence>{detail && <Modal title={detail.title} onClose={() => setDetail(null)}><span className="detail-kind">{detail.kind}</span><dl className="detail-list"><div><dt>日期</dt><dd>{dateLabel(detail.date)}</dd></div><div><dt>時間</dt><dd>{detail.start ? `${detail.start}${detail.end ? ` — ${detail.end}` : ''}` : '全天'}</dd></div><div><dt>地點</dt><dd>{detail.room}</dd></div></dl><p className="secondary">{detail.description}</p>{detail.sourceUrl && <p><a href={detail.sourceUrl} target="_blank" rel="noreferrer">查看校方公告</a></p>}<button className="button full-width" onClick={() => { chooseDay(detail.date); go('calendar'); }}>在行事曆查看 <ArrowUpRight size={16}/></button></Modal>}</ModalPresence>
  </>;
}
