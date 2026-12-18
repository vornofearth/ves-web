import express from 'express';
import multer from 'multer';
import mysql from 'mysql2/promise';
import {createAdminHandler} from './admin.mjs';
import {productionPage} from './production-page.mjs';
import {productionConfig,productionEnvironment} from './production-config.mjs';
import {validate,InputError,referenceYear,reference,requestHash} from './validation.mjs';
const env=productionEnvironment(process.env);
const cfg=productionConfig(env);
const pool=cfg.dbReady?mysql.createPool({host:process.env.DB_HOST,port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:process.env.DB_NAME,connectionLimit:3,queueLimit:10,charset:'utf8mb4',timezone:'Z'}):null;
const app=express();app.disable('x-powered-by');
app.use((req,res,next)=>{res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Strict-Transport-Security':'max-age=31536000','Content-Security-Policy':"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"});next();});
if(pool&&cfg.adminReady)app.use('/admin',createAdminHandler({pool,env:{...env,VES_MODE:'production'},submissionsEnabled:cfg.open}));
for(const [path,view] of [['/','home'],['/quote','quote'],['/contact','contact'],['/privacy','privacy']])app.get(path,(req,res)=>res.type('html').send(productionPage(cfg.open,view)));
app.get('/healthz',(req,res)=>res.json({ok:true,mode:'production',enquiriesEnabled:cfg.open}));
app.get('/robots.txt',(req,res)=>res.type('text').send('User-agent: *\nDisallow: /api/\nDisallow: /admin/\nDisallow: /healthz\n'));
let active=0,windowStarted=Date.now(),attempts=0;
function admit(req,res,next){
  if(!cfg.open||!pool)return res.status(503).json({error:'Online enquiries are not available. Please contact hello@vaughnelectrical.com.au.'});
  if(req.get('origin')!==cfg.origin||req.get('x-ves-request')!=='production')return res.status(403).json({error:'Invalid request origin.'});
  if(!req.is('multipart/form-data'))return res.status(415).json({error:'Expected form data.'});
  const length=Number(req.get('content-length'));if(!Number.isFinite(length)||length<=0||length>64*1024)return res.status(413).json({error:'Form size invalid.'});
  if(Date.now()-windowStarted>=60000){windowStarted=Date.now();attempts=0;}
  if(attempts>=20||active>=3)return res.status(429).json({error:'Please try again shortly or email us.'});
  attempts++;active++;let released=false;function release(){if(!released){released=true;active--;}}res.once('finish',release);res.once('close',release);next();
}
const upload=multer({limits:{files:0,fields:8,fieldSize:12000,parts:10,headerPairs:100}}).none();
async function persist(d,hash){
  const conn=await pool.getConnection();
  try{
    await conn.beginTransaction();
    const [existing]=await conn.execute('SELECT reference,request_hash FROM ves_enquiries WHERE request_id=? FOR UPDATE',[d.requestId]);
    if(existing.length){await conn.rollback();return existing[0].request_hash===hash?{reference:existing[0].reference,replayed:true}:{conflict:true};}
    const year=referenceYear();await conn.execute('INSERT INTO ves_counters(ref_year,next_number) VALUES (?,1) ON DUPLICATE KEY UPDATE ref_year=ref_year',[year]);
    const [rows]=await conn.execute('SELECT next_number FROM ves_counters WHERE ref_year=? FOR UPDATE',[year]);const ref=reference(year,Number(rows[0].next_number),'production');
    await conn.execute('UPDATE ves_counters SET next_number=next_number+1 WHERE ref_year=?',[year]);
    const [insert]=await conn.execute('INSERT INTO ves_enquiries(reference,request_id,request_hash,customer,telephone,email,location,category,description,acknowledged_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6))',[ref,d.requestId,hash,d.customer,d.telephone,d.email||null,d.location,d.category,d.description]);
    await conn.execute("INSERT INTO ves_events(enquiry_id,event_type,created_at) VALUES (?,'received',UTC_TIMESTAMP(6))",[insert.insertId]);await conn.execute('INSERT INTO ves_notification_outbox(enquiry_id,created_at) VALUES (?,UTC_TIMESTAMP(6))',[insert.insertId]);await conn.commit();return {reference:ref,replayed:false};
  }catch(err){await conn.rollback().catch(()=>{});if(['ER_DUP_ENTRY','ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(err.code)){const [existing]=await conn.execute('SELECT reference,request_hash FROM ves_enquiries WHERE request_id=?',[d.requestId]);if(existing.length)return existing[0].request_hash===hash?{reference:existing[0].reference,replayed:true}:{conflict:true};}throw err;}finally{conn.release();}
}
app.post('/api/enquiries',admit,upload,async(req,res,next)=>{try{const d=validate(req.body),saved=await persist(d,requestHash(d,[]));if(saved.conflict)return res.status(409).json({error:'Request identifier already used for different details. Refresh the form.'});res.status(saved.replayed?200:201).json({reference:saved.reference});}catch(e){next(e);}});
app.use((req,res)=>res.status(404).type('text').send('Not found.'));
app.use((err,req,res,next)=>{if(res.headersSent)return next(err);if(err instanceof InputError)return res.status(400).json({error:err.message});if(err instanceof multer.MulterError)return res.status(400).json({error:'Check form limits; attachments are not accepted.'});console.error('VES production request failed:',typeof err.code==='string'?err.code:'INTERNAL');return res.status(503).json({error:'Could not confirm enquiry. Retry without editing, or contact us by email.'});});
const server=app.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('VES production server started; enquiries '+(cfg.open?'enabled':'closed')));
server.requestTimeout=30000;server.headersTimeout=15000;
