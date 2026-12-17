import test from 'node:test';
import assert from 'node:assert/strict';
import {notificationConfig,renderNotification} from '../notification-render.mjs';
const env={VES_MODE:'staging',VES_EMAIL_ENABLED:'yes',VES_EMAIL_FROM:'sender@example.invalid',VES_EMAIL_TEST_TO:'receiver@example.invalid',STAGING_ORIGIN:'https://staging.example.invalid'};
const sample={reference:'TEST-VES-2026-000001',created_at:'2026-12-17T10:05:46Z',customer:'Example Customer',telephone:'0491 570 006',email:'customer@example.invalid',location:'Example NSW',category:'electrical',description:'Synthetic fixture only.'};
test('notification is off by default and refuses production',()=>{
  for(const v of [{},{...env,VES_EMAIL_ENABLED:'no'},{...env,VES_MODE:'production'}])assert.equal(renderNotification(sample,v),null);
});
test('fixed recipient and authenticated sender, optional customer reply-to only',()=>{
  const m=renderNotification({...sample,to:'wrong@example.invalid'},env);
  assert.deepEqual(m.to,{address:env.VES_EMAIL_TEST_TO});
  assert.equal(m.from.address,env.VES_EMAIL_FROM);
  assert.deepEqual(m.replyTo,{address:sample.email});
});
test('plain text and branded HTML include reference and description',()=>{
  const m=renderNotification(sample,env);
  assert.match(m.subject,/^\[TEST\] VES enquiry/);
  for(const b of [m.text,m.html]){assert.match(b,/TEST-VES-2026-000001/);assert.match(b,/Synthetic fixture only/);assert.match(b,/https:\/\/staging.example.invalid\/admin\/enquiries\//);}
});
test('untrusted fields are escaped in HTML',()=>{
  const m=renderNotification({...sample,customer:'<img src=x onerror=alert(1)>',description:'<script>alert(1)</script>\n&'},env);
  assert.doesNotMatch(m.html,/<img|<script>/);assert.match(m.html,/&lt;script&gt;/);assert.match(m.html,/&amp;/);
});
test('unsafe or multiple reply-to addresses omitted',()=>{
  for(const email of ['','bad','a@example.invalid,b@example.invalid','a@example.invalid\r\nBcc: x@y.invalid','Name <x@y.invalid>','a..b@example.invalid']){
    const m=renderNotification({...sample,email},env);assert.equal(m.replyTo,undefined);
  }
});
test('configuration rejects injected or multiple fixed addresses and unsafe origin',()=>{
  for(const patch of [{VES_EMAIL_FROM:'a@b.invalid\nBcc: x@y.invalid'},{VES_EMAIL_TEST_TO:'x@y.invalid,z@y.invalid'},{STAGING_ORIGIN:'http://staging.example.invalid'},{STAGING_ORIGIN:'https://user:pass@staging.example.invalid'},{STAGING_ORIGIN:'https://staging.example.invalid/path'}])assert.throws(()=>notificationConfig({...env,...patch}));
});
test('stable message identifier and no real references',()=>{
  const m=renderNotification(sample,env);
  assert.equal(m.messageId,renderNotification({...sample,description:'Other fixture'},env).messageId);
  assert.throws(()=>renderNotification({...sample,reference:'VES-2026-000001'},env));
  assert.throws(()=>renderNotification({...sample,reference:'TEST-VES-2026-000001\r\nBcc: bad'},env));
});
test('invalid category, date or oversized description fail closed',()=>{
  for(const patch of [{category:'__proto__'},{category:'other\r\nBcc'},{created_at:'bad'},{description:'x'.repeat(3001)}])assert.throws(()=>renderNotification({...sample,...patch},env));
});
