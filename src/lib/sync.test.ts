import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localSnapshot,mergePart,sectionForView} from './sync.ts';
test('anonymous snapshot contains no invented school data; focused section controls priority',()=>{
 const s=localSnapshot();assert.equal(s.source,'local');assert.deepEqual(s.courses,[]);assert.deepEqual(s.gradeTerms,{});assert.equal(s.calendar,undefined);
 assert.equal(sectionForView('grades'),'grades');assert.equal(sectionForView('calendar'),'calendar');assert.equal(sectionForView('timetable'),'courses');
});
test('incremental merge preserves independent data and known calendar bounds',()=>{
 const s=localSnapshot();s.calendarEvents=[{id:'a',title:'synthetic',date:'2026-09-16',start:'',end:'',room:'',category:'校務',description:''}];s.term.start='2026-09-01';
 const next=mergePart(s,{section:'courses',term:{id:s.term.id,start:null,end:null},courses:[]});assert.equal(next.term.start,s.term.start);assert.deepEqual(next.calendarEvents,s.calendarEvents);assert.equal(next.source,'ntou');
 const grades=mergePart(next,{section:'grades',gradeTerms:{'114-1':[]},gradesStatus:'no_records_returned'});assert.deepEqual(grades.calendarEvents,s.calendarEvents);assert.deepEqual(grades.gradeTerms,{'114-1':[]});
});
