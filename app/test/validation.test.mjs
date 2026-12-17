import test from 'node:test';
import assert from 'node:assert/strict';
import {validate, referenceYear, reference, requestHash, InputError} from '../validation.mjs';
const sample={requestId:'c67f1110-19ca-4df1-98aa-5e3a9dd8b8f3',customer:'Example',telephone:'0400 000 000',email:'test@example.invalid',location:'Armidale',category:'technical',description:'Fictional test',acknowledgement:'yes'};
test('normalisation and category',()=>assert.equal(validate({...sample,customer:' Example '}).customer,'Example'));
test('optional email',()=>assert.equal(validate({...sample,email:''}).email,''));
test('invalid inputs rejected',()=>{
  for(const patch of [{customer:''},{telephone:'bad'},{email:'bad'},{category:'unknown'},{acknowledgement:'no'},{requestId:'bad'},{description:'x'.repeat(3001)},{customer:['a','b']}]) assert.throws(()=>validate({...sample,...patch}),InputError);
});
test('Sydney year boundary and test-only references',()=>{
  assert.equal(referenceYear(new Date('2026-12-31T13:00:00Z')),2027);
  assert.equal(reference(2027,1),'TEST-VES-2027-000001');
  assert.throws(()=>reference(2027,0));
});
test('idempotency fingerprints',()=>{
  const d=validate(sample);
  assert.equal(requestHash(d,['a']),requestHash({...d,requestId:'ignored'},['a']));
  assert.notEqual(requestHash(d,['a']),requestHash(d,['b']));
  assert.notEqual(requestHash(d,['a']),requestHash({...d,description:'different'},['a']));
});
