import {courseScheduleNote} from './lib/course-schedule';
import {usePageState,validDate,validTerm} from './lib/page-state';
import {useErrorDialog} from './design-system/Errors';

import {useSurfaceMotion} from './design-system/interaction';
import {useEffect,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,Plus} from 'lucide-react';
import type {AcademicSnapshot,TimetableData} from '../packages/contracts';
import {Timetable} from './Timetable';
import {visibleSnapshot,type Workspace} from './platform/workspace-model';
import {shiftDate,weekStart,type AgendaItem} from './lib/model';
import {SectionHeading,EmptyState} from './design-system/components';
export function TimetableView({snapshot,workspace,onChange,load,onEdit,onSelect,today,syncing}:{snapshot:AcademicSnapshot;workspace:Workspace;onChange:(w:Workspace)=>Promise<void>;load:(term:string,signal?:AbortSignal)=>Promise<TimetableData>;onEdit:(snapshot:AcademicSnapshot)=>void;onSelect:(item:AgendaItem)=>void;today:string;syncing:boolean}){
 const report=useErrorDialog();
 const [term,setTerm]=usePageState('timetable.term',snapshot.term.id,validTerm),[week,setWeek]=usePageState('timetable.week',weekStart(today),validDate),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const motion=useSurfaceMotion<HTMLDivElement>(`${term}:${week}:${busy}`);
 const controller=useRef<AbortController|null>(null),latest=useRef(workspace);latest.current=workspace;
 useEffect(()=>()=>controller.current?.abort(),[]);
 const terms=[...new Set([snapshot.term.id,...Object.keys(snapshot.gradeTerms),...Object.keys(workspace.timetables||{})])].sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}));
 const record=term===snapshot.term.id?snapshot:workspace.timetables?.[term];
 const raw=record?{...snapshot,...record,term:record.term}:undefined;
 const data=raw?visibleSnapshot(workspace,raw):undefined;
 const historical=term!==snapshot.term.id;
 async function choose(id:string,force=false){
  controller.current?.abort();setTerm(id);setError('');
  if(!force&&(id===snapshot.term.id||latest.current.timetables?.[id])){setBusy(false);return;}
  if(syncing){setBusy(false);return;}
  if(snapshot.source==='demo'){setError('示範模式沒有這個學期的課表');return;}
  const control=new AbortController();controller.current=control;const owner=workspace.owner;setBusy(true);
  try{const table=await load(id,control.signal);if(control.signal.aborted||latest.current.owner!==owner)return;if(table.term.id!==id)throw Error('課表學期不符，未保存資料');await onChange({...latest.current,timetables:{...latest.current.timetables,[id]:table}});}
  catch(e){if(!control.signal.aborted&&!(e&&typeof e==='object'&&'code' in e&&e.code==='UNAUTHORIZED')){setError('課表讀取失敗');report(e);}}
  finally{if(controller.current===control)setBusy(false);}
 }
 return <div ref={motion}><div className="content-controls"><select aria-label="課表學期" value={term} disabled={busy} onChange={e=>void choose(e.target.value)}>{terms.map(id=><option key={id} value={id}>{id} 學期</option>)}</select>{historical&&<button className="text-button" disabled={busy||syncing} onClick={()=>void choose(term,true)}>重新取得</button>}<button className="text-button" aria-label="新增課程" disabled={!raw||busy} onClick={()=>raw&&onEdit(raw)}><Plus size={18}/><span>新增課程</span></button>{!historical&&<div className="date-controls"><button className="icon-button" aria-label="上一週" onClick={()=>setWeek(shiftDate(week,-7))}><ChevronLeft size={18}/></button><button className="text-button" onClick={()=>setWeek(weekStart(today))}>{week===weekStart(today)?'本週':week.slice(5).replace('-','/')}</button><button className="icon-button" aria-label="下一週" onClick={()=>setWeek(shiftDate(week,7))}><ChevronRight size={18}/></button></div>}</div>
 {busy&&<div className="timetable-loading" role="status" aria-live="polite" aria-busy="true"><progress aria-label="讀取學期課表"/><p>正在取得 {term} 課表，請稍候…</p></div>}{error&&<button className="text-button" disabled={busy} onClick={()=>void choose(term,true)}>重新取得課表</button>}
 {data&&!busy?<><Timetable snapshot={data} week={week} today={today} recurring={historical} onSelect={item=>onSelect(historical?{...item,academicTerm:term}:item)}/>{historical&&<p className="footnote">歷史學期顯示每週固定時段；已保存於本機。</p>}{data.timetable?.status==='partial'&&<p className="footnote">已略過 {data.timetable.ignoredCells} 個無法對應的格子，修課清單仍完整保留。</p>}<section className="section-space"><SectionHeading title="學期課程" meta={`${data.enrolledCourses?.length||0} 門課`}/><div className="course-index">{data.enrolledCourses?.map(c=><div key={c.id}><span>{c.title}{courseScheduleNote(c,data.courses)&&<small className="course-schedule-note">{courseScheduleNote(c,data.courses)}</small>}</span><span className="secondary">{c.credits} 學分</span></div>)}</div></section></>:!busy&&!error&&(syncing?<div className="timetable-loading" role="status"><progress aria-label="讀取學期課表"/><p>正在背景取得 {term} 課表…</p></div>:<EmptyState title="尚未保存此學期課表"><button className="button" onClick={()=>void choose(term)}>取得此學期課表</button></EmptyState>)}</div>;
}
