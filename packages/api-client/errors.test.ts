import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApiClient,ApiClientError} from './index.ts';
import {errorMessage} from '../../src/lib/error-message.ts';
test('platform errors preserve safe status and trace without exposing body',async()=>{
 for(const body of ['<html>private details</html>','{"title":"private details"}','null','{']){
 const api=createApiClient('',async()=>new Response(body,{status:503,headers:{'content-type':'application/json','cf-ray':'abc-TPE'}}));
 await assert.rejects(api.session(),(e:unknown)=>e instanceof ApiClientError&&e.status===503&&e.requestId==='abc-TPE'&&!e.message.includes('private'));
 }
});
test('school error keeps diagnostic code and request identifier',async()=>{
 const api=createApiClient('',async()=>Response.json({error:{code:'UPSTREAM_UNAVAILABLE',diagnosticCode:'CAPTCHA_IMAGE_UNAVAILABLE',message:'驗證碼圖片暫時無法取得，請稍後重新登入。'},requestId:'test-id'},{status:503}));
 try {await api.session();assert.fail();}catch(e){const m=errorMessage(e);assert.equal(m.code,'CAPTCHA_IMAGE_UNAVAILABLE');assert.equal(m.requestId,'test-id');assert.equal(m.status,503);}
});
test('network failure has actionable copy, caller cancellation is preserved',async()=>{
 const api=createApiClient('',async()=>{throw TypeError('raw browser message');});
 await assert.rejects(api.session(),(e:unknown)=>e instanceof ApiClientError&&e.code==='NETWORK_UNAVAILABLE');
 const c=new AbortController();c.abort();await assert.rejects(api.getPart('grades',c.signal),TypeError);
 assert.equal(errorMessage(new SyntaxError('private backup content')).code,'BACKUP_INVALID_JSON');
 assert.equal(errorMessage(new Error('internal implementation')).code,'LOCAL_OPERATION_FAILED');
});
