import express from 'express';
import multer from 'multer';
import mysql from 'mysql2/promise';
import {timingSafeEqual} from 'node:crypto';
import page from './page.mjs';
import {createAdminHandler} from './admin.mjs';
import {validate, InputError, referenceYear, reference, requestHash} from './validation.mjs';

const required = key => {
  const v=process.env[key];
  if (!v) throw Error('Missing environment variable: '+key);
  return v;
};
if (process.env.VES_MODE !== 'staging') throw Error('This build is staging-only.');
const origin = new URL(required('STAGING_ORIGIN'));
if (origin.protocol !== 'https:' || origin.pathname !== '/' || origin.search || origin.hash || origin.username || origin.password) throw Error('Set STAGING_ORIGIN to the HTTPS origin only.');
const username=required('STAGING_USER'), password=required('STAGING_PASSWORD');
if (username.includes(':') || password.length<24) throw Error('Use a dedicated staging username and a random password of at least 24 characters.');
const expected=Buffer.from(username+':'+password);
const pool=mysql.createPool({host:required('DB_HOST'),port:Number(process.env.DB_PORT||3306),user:required('DB_USER'),password:required('DB_PASSWORD'),database:required('DB_NAME'),connectionLimit:3,waitForConnections:true,queueLimit:10,charset:'utf8mb4',timezone:'Z'});
const app=express();
app.disable('x-powered-by');
app.use((req,res,next)=>{
  res.set({'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"});
  next();
});
// Admin is mounted before the demo gate and has an independent fail-closed gate.
app.use('/admin',createAdminHandler({pool,env:process.env,stagingUser:username,stagingPassword:password}));
app.use((req,res,next)=>{
  const raw=req.get('authorization')||'';
  let got=Buffer.alloc(0);
  if (/^Basic /i.test(raw)) got=Buffer.from(raw.slice(6),'base64');
  if (got.length!==expected.length || !timingSafeEqual(got,expected)) {
    res.set('WWW-Authenticate','Basic realm="VES private staging", charset="UTF-8"');
    return res.status(401).send('Private staging. Authentication required.');
  }
  next();
});
app.get('/',(req,res)=>res.type('html').send(page));
app.get('/healthz',async(req,res)=>{
  try {
    for (const sql of ['SELECT ref_year,next_number FROM ves_counters LIMIT 0','SELECT id FROM ves_enquiries LIMIT 0','SELECT storage_bucket,object_key,object_version,storage_status,verified_at FROM ves_photos LIMIT 0','SELECT id FROM ves_events LIMIT 0','SELECT id FROM ves_notification_outbox LIMIT 0']) await pool.query(sql);
    res.json({ok:true,mode:'staging',submissionsEnabled:process.env.ALLOW_TEST_SUBMISSIONS==='yes',photoUploadsEnabled:false});
  }
  catch { res.status(503).json({ok:false,mode:'staging'}); }
});
// Until the external storage adapter is implemented, reject every file part.
const upload=multer({limits:{files:0,fields:8,fieldSize:16000,parts:10,headerPairs:100}}).none();
let active=0, windowStarted=Date.now(), attempts=0;
function admit(req,res,next) {
  if (process.env.ALLOW_TEST_SUBMISSIONS!=='yes') return res.status(503).json({error:'Staging submissions are disabled.'});
  if (req.get('origin')!==origin.origin || req.get('x-ves-request')!=='staging') return res.status(403).json({error:'Invalid request origin.'});
  if (!req.is('multipart/form-data')) return res.status(415).json({error:'Expected multipart data.'});
  const length=Number(req.get('content-length'));
  if (Number.isFinite(length)&&length>256*1024) return res.status(413).json({error:'Upload too large.'});
  if (Date.now()-windowStarted>=60000) { windowStarted=Date.now(); attempts=0; }
  if (attempts>=12 || active>=2) return res.status(429).json({error:'Staging is busy. Try again shortly.'});
  attempts++; active++;
  let released=false;
  res.once('finish',release); res.once('close',release);
  function release(){if(!released){released=true;active--;}}
  next();
}
async function persist(d,hash) {
  const conn=await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [existing]=await conn.execute('SELECT reference,request_hash FROM ves_enquiries WHERE request_id=? FOR UPDATE',[d.requestId]);
    if (existing.length) {
      await conn.rollback();
      if (existing[0].request_hash!==hash) return {conflict:true};
      return {reference:existing[0].reference,replayed:true};
    }
    const year=referenceYear();
    await conn.execute('INSERT INTO ves_counters(ref_year,next_number) VALUES (?,1) ON DUPLICATE KEY UPDATE ref_year=ref_year',[year]);
    const [rows]=await conn.execute('SELECT next_number FROM ves_counters WHERE ref_year=? FOR UPDATE',[year]);
    const number=Number(rows[0].next_number), ref=reference(year,number);
    await conn.execute('UPDATE ves_counters SET next_number=next_number+1 WHERE ref_year=?',[year]);
    const [insert]=await conn.execute('INSERT INTO ves_enquiries(reference,request_id,request_hash,customer,telephone,email,location,category,description,acknowledged_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6))',[ref,d.requestId,hash,d.customer,d.telephone,d.email||null,d.location,d.category,d.description]);
    const id=insert.insertId;
    await conn.execute("INSERT INTO ves_events(enquiry_id,event_type,created_at) VALUES (?,'received',UTC_TIMESTAMP(6))",[id]);
    await conn.execute("INSERT INTO ves_notification_outbox(enquiry_id,created_at) VALUES (?,UTC_TIMESTAMP(6))",[id]);
    await conn.commit();
    return {reference:ref,replayed:false};
  } catch(err) {
    await conn.rollback().catch(()=>{});
    if (err.code==='ER_DUP_ENTRY'||err.code==='ER_LOCK_DEADLOCK'||err.code==='ER_LOCK_WAIT_TIMEOUT') {
      const [existing]=await conn.execute('SELECT reference,request_hash FROM ves_enquiries WHERE request_id=?',[d.requestId]);
      if(existing.length) return existing[0].request_hash===hash?{reference:existing[0].reference,replayed:true}:{conflict:true};
    }
    throw err;
  } finally { conn.release(); }
}
app.post('/api/enquiries',admit,upload,async(req,res,next)=>{
  try {
    const d=validate(req.body);
    const hash=requestHash(d,[]);
    const saved=await persist(d,hash);
    if(saved.conflict) return res.status(409).json({error:'Request identifier already used for different details. Reset the demonstration.'});
    return res.status(saved.replayed?200:201).json({reference:saved.reference,test:true});
  } catch(err) { next(err); }
});
app.use((req,res)=>res.status(404).json({error:'Not found.'}));
app.use((err,req,res,next)=>{
  if(res.headersSent) return next(err);
  if(err instanceof InputError) return res.status(400).json({error:err.message});
  if(err instanceof multer.MulterError) return res.status(400).json({error:'Attachments are not accepted yet. Check the test form limits.'});
  console.error('VES staging request failed:',typeof err.code==='string'?err.code:'INTERNAL');
  return res.status(503).json({error:'Could not confirm the test enquiry. Retry with the same details.'});
});
const server=app.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('VES staging server started'));
server.requestTimeout=120000;
server.headersTimeout=15000;
