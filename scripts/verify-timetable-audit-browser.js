// Synthetic data only. Run against a fresh preview browser session.
async page=>{
 let requests=0,fail=false;let table;
 await page.route('**/api/v1/**',async route=>{const path=route.request().url().split('/api/v1/')[1];if(path==='auth/session')return route.fulfill({contentType:'application/json',body:JSON.stringify({data:{authenticated:true,profileId:'qa-audit'}})});if(path.startsWith('timetable?')){requests++;await page.waitForTimeout(250);return route.fulfill({status:fail?503:200,contentType:'application/json',body:JSON.stringify(fail?{error:{code:'UPSTREAM_UNAVAILABLE',message:'教務暫時無法回應'},requestId:'qa-failed'}:{data:table})});}throw Error('Unexpected API '+path);});
 await page.goto('http://127.0.0.1:4173');
 table=await page.evaluate(async()=>{
 const enrolled=[{id:'C:A',code:'C',title:'範例連堂課程',teacher:'範例教師',credits:3},{id:'D:A',code:'D',title:'範例通識課程',teacher:'範例教師',credits:2}];
 const courses=['13:10','14:10','15:10'].map((start,i)=>({...enrolled[0],id:'C:A-2-'+start,day:2,start,end:['14:00','15:00','16:00'][i],room:i===1?'ROOM-B':'ROOM-A'}));
 const snapshot={source:'ntou',referenceDate:'2026-09-16',term:{id:'115-1',start:null,end:null},courses,enrolledCourses:enrolled,gradeTerms:{'114-1':[]},calendarEvents:[],timetable:{status:'available',ignoredCells:0,reconciledCells:0}};
 const table={...snapshot,term:{id:'114-1',start:null,end:null}};const workspace={version:1,owner:'qa-audit',snapshot,edits:{},courses:[],events:[],timetables:{'114-1':table}};
 const db=await new Promise(resolve=>{const r=indexedDB.open('ntouer-local',1);r.onsuccess=()=>resolve(r.result);});await new Promise(resolve=>{const tx=db.transaction('records','readwrite');tx.objectStore('records').put(workspace,'workspace:qa-audit');tx.objectStore('records').put('qa-audit','active-owner');tx.oncomplete=resolve;});db.close();sessionStorage.clear();return table;});
 await page.reload();await page.getByRole('navigation').getByRole('button',{name:'課表',exact:true}).click();await page.getByLabel('課表學期').selectOption('114-1');
 if(requests)throw Error('Cached selection fetched automatically');
 await page.getByText('尚無上課時段；課程仍保留在清單中').waitFor();await page.getByText(/不同節次使用不同教室/).waitFor();if(await page.locator('.course-block').count()!==3)throw Error('Changed rooms merged');
 for(const [width,height] of [[399,799],[1366,900]]){await page.setViewportSize({width,height});await page.locator('.course-index').scrollIntoViewIfNeeded();await page.screenshot({path:`output/audit-${width}.png`});if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Horizontal overflow');}
 await page.getByRole('button',{name:'重新取得',exact:true}).click();await page.getByText('正在取得 114-1 課表，請稍候…').waitFor();await page.getByText('尚無上課時段；課程仍保留在清單中').waitFor();if(requests!==1)throw Error('Refresh did not fetch');
 fail=true;await page.getByRole('button',{name:'重新取得',exact:true}).click();await page.getByText('教務暫時無法回應').waitFor();await page.getByRole('button',{name:'知道了',exact:true}).click();await page.getByText('尚無上課時段；課程仍保留在清單中').waitFor();
 fail=false;await page.getByRole('button',{name:'重新取得課表',exact:true}).click();await page.getByText('尚無上課時段；課程仍保留在清單中').waitFor();if(requests!==3)throw Error('Retry used stale cache');
 await page.context().setOffline(true);await page.getByRole('navigation').getByRole('button',{name:'首頁',exact:true}).click();await page.getByRole('navigation').getByRole('button',{name:'課表',exact:true}).click();await page.getByText('尚無上課時段；課程仍保留在清單中').waitFor();await page.context().setOffline(false);
 return {requests,roomChangesPreserved:true,missingTimeVisible:true,failedRefreshKeepsCache:true,offlineCache:true};
}
