import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdminHandler,adminCredentials,authorised} from '../admin.mjs';
const env={VES_ADMIN_USER:'admin-test',VES_ADMIN_PASSWORD:'fictional-only-test-pass-123456789',ALLOW_TEST_SUBMISSIONS:'no'};
const stagingUser='staging-test',stagingPassword='fictional-staging-pass-123456789';
const basic=(u,p)=>'Basic '+Buffer.from(u+':'+p).toString('base64');
const good=basic(env.VES_ADMIN_USER,env.VES_ADMIN_PASSWORD);
const ordinary=basic(stagingUser,stagingPassword);
function fixture({rows=[],fail=false}={}){
  const calls=[];
  const conn={
    async query(sql){calls.push([sql]);if(sql==='START TRANSACTION READ ONLY')return [[]];if(fail)throw Error('secret database detail');return [rows]},
    async execute(sql,args){calls.push([sql,args]);if(fail)throw Error('secret database detail');if(sql.includes('FROM ves_enquiries WHERE reference'))return [rows];if(sql.includes('AS pending'))return [[{pending:1}]];if(sql.includes('AS received'))return [[{total:1,received:1}]];if(sql.includes('COUNT(*)'))return [[{total:0}]];return [[]]},
    async rollback(){calls.push(['ROLLBACK']);},release(){calls.push(['RELEASE']);}
  };
  return {calls,pool:{async getConnection(){calls.push(['CONNECT']);return conn;}}};
}
async function request(options={}){
  const {pool,calls}=fixture(options);
  const handler=createAdminHandler({pool,env:options.env??env,stagingUser,stagingPassword});
  const headers={};let body,status;
  const res={set(k,v){if(typeof k==='string')headers[k]=v;else Object.assign(headers,k);return this},status(s){status=s;return this},type(){return this},send(b){body=b;return this}};
  await handler({method:options.method??'GET',path:options.path??'/enquiries',query:options.query??{},get:()=>options.auth},res);
  return {status,body,headers,calls};
}
test('admin disabled by default and on reused credentials',async()=>{
  for(const config of [{},{...env,VES_ADMIN_USER:stagingUser},{...env,VES_ADMIN_PASSWORD:stagingPassword},{...env,VES_ADMIN_PASSWORD:'short'}]){
    assert.equal(adminCredentials(config,stagingUser,stagingPassword),null);
    const r=await request({env:config,auth:good});assert.equal(r.status,404);assert.deepEqual(r.calls,[]);
  }
});
test('authentication separates staging and admin and rejects malformed credentials',async()=>{
  for(const auth of [undefined,ordinary,'Basic !!!',good+'!',basic(env.VES_ADMIN_USER,'wrong')]){
    const r=await request({auth});assert.equal(r.status,401);assert.match(r.headers['WWW-Authenticate'],/administration/);assert.deepEqual(r.calls,[]);
  }
  assert.equal(authorised(good,adminCredentials(env,stagingUser,stagingPassword)),true);
});
test('non-read methods blocked without database access',async()=>{
  for(const method of ['POST','PUT','PATCH','DELETE','OPTIONS']){
    const r=await request({auth:good,method});assert.equal(r.status,405);assert.equal(r.headers.Allow,'GET, HEAD');assert.deepEqual(r.calls,[]);
  }
});
test('authenticated list escapes user-controlled values and uses read-only transaction',async()=>{
  const r=await request({auth:good,rows:[{cursor_id:'1',reference:'TEST-VES-2026-000001',category:'<script>alert(1)</script>',status:'received'}]});
  assert.equal(r.status,200);assert.match(r.body,/TEST-VES-2026-000001/);assert.match(r.body,/&lt;script&gt;/);assert.doesNotMatch(r.body,/<script>/);assert.match(r.headers['Cache-Control'],/no-store/);assert.deepEqual(r.calls[1],['START TRANSACTION READ ONLY']);assert.deepEqual(r.calls.slice(-2),[['ROLLBACK'],['RELEASE']]);
});
test('bounded cursor uses prepared query and rejects malformed values before database',async()=>{
  const r=await request({auth:good,query:{before:'42'}});assert.equal(r.status,200);assert.ok(r.calls.some(c=>c[0].includes('WHERE id < ?')&&c[1][0]==='42'));
  for(const before of ['0','1 OR 1=1','18446744073709551616',['1','2']]){
    const invalid=await request({auth:good,query:{before}});assert.equal(invalid.status,400);assert.deepEqual(invalid.calls,[]);
  }
});
test('detail uses a bound reference, escapes description and never returns storage keys',async()=>{
  const r=await request({auth:good,path:'/enquiries/TEST-VES-2026-000001',rows:[{enquiry_id:'1',reference:'TEST-VES-2026-000001',description:'<img src=x onerror=alert(1)>',object_key:'do-not-return'}]});
  assert.equal(r.status,200);assert.match(r.body,/&lt;img/);assert.doesNotMatch(r.body,/<img|do-not-return/);assert.ok(r.calls.some(c=>c[0].includes('WHERE reference=?')&&c[1][0]==='TEST-VES-2026-000001'));
});
test('unknown references and unavailable database do not leak details',async()=>{
  const missing=await request({auth:good,path:'/enquiries/TEST-VES-2026-000002'});assert.equal(missing.status,404);
  const invalid=await request({auth:good,path:'/enquiries/invalid'});assert.equal(invalid.status,404);assert.deepEqual(invalid.calls,[]);
  const error=await request({auth:good,fail:true});assert.equal(error.status,503);assert.doesNotMatch(error.body,/secret database detail/);assert.deepEqual(error.calls.slice(-2),[['ROLLBACK'],['RELEASE']]);
});

test('overview shows aggregate counts and recent references without contact details',async()=>{
  const r=await request({auth:good,path:'/',rows:[{cursor_id:'1',reference:'TEST-VES-2026-000001',category:'other',status:'received',customer:'private-name-not-for-list'}]});
  assert.equal(r.status,200);assert.match(r.body,/Total enquiries/);assert.match(r.body,/Pending notifications/);assert.match(r.body,/TEST-VES-2026-000001/);assert.doesNotMatch(r.body,/private-name-not-for-list/);
});
test('system screen checks all five tables and reports disabled submissions',async()=>{
  const r=await request({auth:good,path:'/system'});
  assert.equal(r.status,200);assert.match(r.body,/Five schema checks passed/);assert.match(r.body,/Test submissions<\/dt><dd>Disabled/);
  assert.equal(r.calls.filter(c=>c[0].includes('LIMIT 0')).length,5);
});
test('list renders at most 25 rows and links to older page',async()=>{
  const rows=Array.from({length:26},(_,i)=>({cursor_id:String(26-i),reference:'TEST-VES-2026-'+String(26-i).padStart(6,'0'),category:'other',status:'received'}));
  const r=await request({auth:good,rows});
  assert.equal(r.status,200);assert.match(r.body,/before=2/);assert.doesNotMatch(r.body,/TEST-VES-2026-000001/);
});

test('production administration requires its own strong credentials and explicit configuration',async()=>{const prod={...env,VES_MODE:'production',VES_ADMIN_ENABLED:'yes',VES_ADMIN_PASSWORD:'production-fixture-password-123456789',VES_SMTP_PASSWORD:'mailbox-fixture-password-123456789'};const auth=basic(prod.VES_ADMIN_USER,prod.VES_ADMIN_PASSWORD);for(const e of [{...prod,VES_ADMIN_ENABLED:'no'},{...prod,VES_ADMIN_PASSWORD:'short'},{...prod,VES_ADMIN_PASSWORD:prod.VES_SMTP_PASSWORD}]){const r=await request({env:e,auth});assert.equal(r.status,404);assert.deepEqual(r.calls,[]);}const denied=await request({env:prod});assert.equal(denied.status,401);assert.deepEqual(denied.calls,[]);const ok=await request({env:prod,auth,path:'/'});assert.equal(ok.status,200);assert.match(ok.body,/Confidential customer information/);assert.match(ok.headers['Cache-Control'],/no-store/);const write=await request({env:prod,auth,method:'POST'});assert.equal(write.status,405);assert.deepEqual(write.calls,[]);});
test('production admin rejects staging reference before accessing DB',async()=>{const prod={...env,VES_MODE:'production',VES_ADMIN_ENABLED:'yes',VES_ADMIN_PASSWORD:'production-fixture-password-123456789'};const r=await request({env:prod,auth:basic(prod.VES_ADMIN_USER,prod.VES_ADMIN_PASSWORD),path:'/enquiries/TEST-VES-2026-000001'});assert.equal(r.status,404);assert.deepEqual(r.calls,[]);});

test('production admin uses shared brand image with image CSP and retains private caching',async()=>{const prod={...env,VES_MODE:'production',VES_ADMIN_ENABLED:'yes',VES_ADMIN_PASSWORD:'production-fixture-password-123456789'};const r=await request({env:prod,auth:basic(prod.VES_ADMIN_USER,prod.VES_ADMIN_PASSWORD),path:'/'});assert.equal(r.status,200);assert.match(r.body,/<img class="brand-logo" src="\/assets\/ves-logo.webp"/);assert.match(r.headers['Content-Security-Policy'],/img-src 'self'/);assert.match(r.headers['Cache-Control'],/no-store/);});
