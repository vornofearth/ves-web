import test from 'node:test';import assert from 'node:assert/strict';import {IncomingMessage,ServerResponse} from 'node:http';import {Duplex} from 'node:stream';import sharp from 'sharp';import {createProductionApp} from '../production-app.mjs';
const origin='https://vaughnelectrical.com.au';
const cfg={open:true,photosReady:true,adminReady:false,origin};
const img=await sharp({create:{width:32,height:24,channels:3,background:'#1d6fb8'}}).png().toBuffer();
function form(file=img){const data=new FormData();for(const [k,v] of Object.entries({requestId:'00000000-0000-4000-8000-000000000001',customer:'Synthetic HTTP fixture',telephone:'0491570006',email:'',location:'Fictional NSW',category:'other',description:'Isolated test',acknowledgement:'yes'}))data.append(k,v);if(file)data.append('photos',new Blob([file],{type:'image/png'}),'fixture.png');return data;}
async function request(app,path,formData,requestOrigin=origin){
 const chunks=[];const socket=new Duplex({read(){},write(chunk,_encoding,cb){chunks.push(Buffer.from(chunk));cb();}});
 const req=new IncomingMessage(socket);req.url=path;req.method=formData?'POST':'GET';req.httpVersion='1.1';req.httpVersionMajor=1;req.httpVersionMinor=1;
 let body=Buffer.alloc(0);req.headers={host:'vaughnelectrical.com.au'};
 if(formData){const encoded=new Request('https://example.invalid',{method:'POST',body:formData});body=Buffer.from(await encoded.arrayBuffer());req.headers={...req.headers,origin:requestOrigin,'x-ves-request':'production','content-type':encoded.headers.get('content-type'),'content-length':String(body.length)};}
 const res=new ServerResponse(req);res.assignSocket(socket);
 await new Promise((resolve,reject)=>{res.once('finish',resolve);res.once('error',reject);app(req,res);req.complete=true;if(body.length)req.push(body);req.push(null);});
 return {status:res.statusCode,raw:Buffer.concat(chunks).toString()};
}
test('in-process HTTP multipart handler validates photo, preserves idempotency hash and rejects wrong origin and malformed images',async()=>{const calls=[];const app=createProductionApp({cfg,env:{},pool:{},persistEnquiry:async(_p,d,hash,photos)=>{calls.push({d,hash,photos});return {reference:'VES-2026-000001',replayed:calls.length>1};}});const page=await request(app,'/quote');assert.equal(page.status,200);assert.match(page.raw,/<input[^>]*name="photos"[^>]*type="file"/);assert.doesNotMatch(page.raw,/email draft/i);let r=await request(app,'/api/enquiries',form());assert.equal(r.status,201);assert.match(r.raw,/VES-2026-000001/);assert.equal(calls.length,1);assert.equal(calls[0].photos.length,1);assert.equal((await sharp(calls[0].photos[0].data).metadata()).format,'jpeg');r=await request(app,'/api/enquiries',form());assert.equal(r.status,200);assert.equal(calls[0].hash,calls[1].hash);assert.equal((await request(app,'/api/enquiries',form(),'https://wrong.invalid')).status,403);assert.equal((await request(app,'/api/enquiries',form(Buffer.from('fake')))).status,400);assert.equal(calls.length,2);});
