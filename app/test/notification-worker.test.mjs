import test from 'node:test';
import assert from 'node:assert/strict';
import {workerConfig,classifyFailure,createOutboxStore,runOnce} from '../notification-worker.mjs';
const env={VES_MODE:'staging',VES_EMAIL_ENABLED:'yes',VES_EMAIL_FROM:'sender@example.invalid',VES_EMAIL_TEST_TO:'receiver@example.invalid',STAGING_ORIGIN:'https://staging.example.invalid',VES_SMTP_USER:'sender@example.invalid',VES_SMTP_PASSWORD:'fixture-only',VES_EMAIL_MIN_OUTBOX_ID:'2',DB_NAME:'fixture',DB_USER:'fixture',DB_PASSWORD:'fixture',DB_HOST:'localhost'};
const job={outbox_id:'2',attempt:1,token:'fixture-token',reference:'TEST-VES-2026-000002',created_at:'2026-12-17T10:05:46Z',customer:'Example',telephone:'0491 570 006',email:'customer@example.invalid',location:'Example NSW',category:'electrical',description:'Synthetic fixture'};
function harness({row=job,error,finishError=false}={}){
  const calls=[];
  return {calls,store:{async claim(){calls.push('claim');return row;},async finish(j,r){calls.push(['finish',j.outbox_id,r]);if(finishError)throw Error('lost lease');}},transport:{async sendMail(m){calls.push(['send',m.to.address]);if(error)throw error;return {accepted:[m.to.address],rejected:[]};}}};
}
test('disabled worker performs no claims or SMTP calls',async()=>{const h=harness();assert.deepEqual(await runOnce({...h,env:{...env,VES_EMAIL_ENABLED:'no'}}),{state:'disabled'});assert.deepEqual(h.calls,[]);});
test('activation boundary and dedicated sender are mandatory',()=>{for(const patch of [{VES_EMAIL_MIN_OUTBOX_ID:'1'},{VES_EMAIL_MIN_OUTBOX_ID:'x'},{VES_EMAIL_MIN_OUTBOX_ID:'18446744073709551616'},{VES_SMTP_USER:'wrong@example.invalid'},{VES_SMTP_PASSWORD:''}])assert.throws(()=>workerConfig({...env,...patch}));});
test('empty queue does not send',async()=>{const h=harness({row:null});assert.deepEqual(await runOnce({...h,env}),{state:'idle'});assert.deepEqual(h.calls,['claim']);});
test('successful notification is finalized with stable message ID',async()=>{const h=harness();assert.deepEqual(await runOnce({...h,env}),{state:'sent'});assert.equal(h.calls[1][1],env.VES_EMAIL_TEST_TO);assert.equal(h.calls[2][2].state,'sent');assert.match(h.calls[2][2].messageId,/test-ves-2026-000002/);});
test('explicit temporary SMTP rejections use bounded retry schedule',async()=>{assert.deepEqual([1,2,3,4].map(n=>classifyFailure({responseCode:451},n).state),['retry_wait','retry_wait','retry_wait','failed']);assert.deepEqual([1,2,3].map(n=>classifyFailure({responseCode:451},n).delay),[60,300,1800]);const h=harness({error:{responseCode:451}});assert.equal((await runOnce({...h,env})).state,'retry_wait');});
test('permanent rejection fails; ambiguous transport errors never blindly retry',async()=>{assert.equal(classifyFailure({responseCode:550},1).state,'failed');const h=harness({error:{code:'ETIMEDOUT'}});assert.equal((await runOnce({...h,env})).state,'uncertain');});
test('failure to finalize never causes a second send',async()=>{const h=harness({finishError:true});await assert.rejects(runOnce({...h,env}),/lost lease/);assert.equal(h.calls.filter(x=>Array.isArray(x)&&x[0]==='send').length,1);});
test('invalid message fails without sending',async()=>{const h=harness({row:{...job,reference:'VES-2026-000002'}});assert.equal((await runOnce({...h,env})).state,'failed');assert.equal(h.calls.filter(x=>Array.isArray(x)&&x[0]==='send').length,0);});
test('SQL claim locks rows and excludes historical IDs; lease expiry is uncertain',async()=>{
  const calls=[];const conn={async query(sql){calls.push([sql]);},async beginTransaction(){calls.push(['BEGIN']);},async execute(sql,args){calls.push([sql,args]);if(sql.startsWith('SELECT'))return [[{...job,attempt_count:0}]];return [{affectedRows:1}];},async commit(){calls.push(['COMMIT']);},async rollback(){calls.push(['ROLLBACK']);},release(){calls.push(['RELEASE']);}};
  const pool={async getConnection(){return conn;},async execute(sql,args){calls.push([sql,args]);return [{affectedRows:1}];}};
  const s=createOutboxStore(pool,'2'),j=await s.claim();
  assert.equal(j.attempt,1);assert.ok(calls.some(([sql,args])=>sql.includes('FOR UPDATE')&&args[0]==='2'));assert.ok(calls.some(([sql])=>sql.includes("state='uncertain'")&&sql.includes('LEASE_EXPIRED')));assert.deepEqual(calls.slice(-2),[['COMMIT'],['RELEASE']]);
  await s.finish(j,{state:'sent',messageId:'fixture'});assert.match(calls.at(-1)[0],/lease_token=\?/);assert.equal(calls.at(-1)[1].at(-1),j.token);
});
test('claim rollback and lease loss fail safely',async()=>{
  let rolled=false,released=false;const conn={async query(){},async beginTransaction(){},async execute(){throw Error('lock');},async rollback(){rolled=true;},release(){released=true;}};
  const s=createOutboxStore({async getConnection(){return conn;},async execute(){return [{affectedRows:0}];}},'2');
  await assert.rejects(s.claim(),/lock/);assert.ok(rolled&&released);await assert.rejects(s.finish(job,{state:'sent'}),/Lease lost/);
});
