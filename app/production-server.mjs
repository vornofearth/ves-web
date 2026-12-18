import express from 'express';
import multer from 'multer';
import mysql from 'mysql2/promise';
import {createAdminHandler} from './admin.mjs';
import {productionPage} from './production-page.mjs';
import {productionConfig,productionEnvironment} from './production-config.mjs';
import {persist} from './production-persist.mjs';
import {preparePhotos,MAX_FILES,MAX_FILE_BYTES,MAX_TOTAL_BYTES} from './photos.mjs';
import {validate,InputError,requestHash} from './validation.mjs';
const env=productionEnvironment(process.env);
const cfg=productionConfig(env);
const pool=cfg.dbReady?mysql.createPool({host:process.env.DB_HOST,port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:process.env.DB_NAME,connectionLimit:3,queueLimit:10,charset:'utf8mb4',timezone:'Z'}):null;
const app=express();app.disable('x-powered-by');
app.use((req,res,next)=>{res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Strict-Transport-Security':'max-age=31536000','Content-Security-Policy':"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"});next();});
if(pool&&cfg.adminReady)app.use('/admin',createAdminHandler({pool,env:{...env,VES_MODE:'production'},submissionsEnabled:cfg.open,photosEnabled:cfg.photosReady}));
for(const [path,view] of [['/','home'],['/quote','quote'],['/contact','contact'],['/privacy','privacy']])app.get(path,(req,res)=>res.type('html').send(productionPage(cfg.open,view,cfg.photosReady)));
app.get('/healthz',(req,res)=>res.json({ok:true,mode:'production',enquiriesEnabled:cfg.open,photoUploadsEnabled:cfg.open&&cfg.photosReady}));
app.get('/robots.txt',(req,res)=>res.type('text').send('User-agent: *\nDisallow: /api/\nDisallow: /admin/\nDisallow: /healthz\n'));
let active=0,windowStarted=Date.now(),attempts=0;
function admit(req,res,next){
  if(!cfg.open||!pool)return res.status(503).json({error:'Online enquiries are not available. Please contact hello@vaughnelectrical.com.au.'});
  if(req.get('origin')!==cfg.origin||req.get('x-ves-request')!=='production')return res.status(403).json({error:'Invalid request origin.'});
  if(!req.is('multipart/form-data'))return res.status(415).json({error:'Expected form data.'});
  const length=Number(req.get('content-length'));if(!Number.isFinite(length)||length<=0||length>(cfg.photosReady?MAX_TOTAL_BYTES+64*1024:64*1024))return res.status(413).json({error:'Form size invalid.'});
  if(Date.now()-windowStarted>=60000){windowStarted=Date.now();attempts=0;}
  if(attempts>=20||active>=1)return res.status(429).json({error:'Please try again shortly or email us.'});
  attempts++;active++;let released=false,processing=false;const release=()=>{if(!released){released=true;active--;}};req.vesBeginProcessing=()=>{processing=true;};req.vesRelease=release;res.once('finish',()=>{if(!processing)release();});res.once('close',()=>{if(!processing)release();});next();
}
const parser=multer({storage:multer.memoryStorage(),limits:{files:cfg.photosReady?MAX_FILES:0,fileSize:MAX_FILE_BYTES,fields:8,fieldSize:12000,parts:15,headerPairs:100}});
const upload=cfg.photosReady?parser.array('photos',MAX_FILES):parser.none();
app.post('/api/enquiries',admit,upload,async(req,res,next)=>{req.vesBeginProcessing();try{const d=validate(req.body),photos=await preparePhotos(req.files||[]),saved=await persist(pool,d,requestHash(d,photos.map(p=>p.sourceHash)),photos);if(saved.conflict)return res.status(409).json({error:'Request identifier already used for different details. Refresh the form.'});res.status(saved.replayed?200:201).json({reference:saved.reference});}catch(e){next(e);}finally{req.vesRelease();}});
app.use((req,res)=>res.status(404).type('text').send('Not found.'));
app.use((err,req,res,next)=>{if(res.headersSent)return next(err);if(err instanceof InputError)return res.status(400).json({error:err.message});if(err instanceof multer.MulterError)return res.status(400).json({error:'Check form limits: up to five photos, 5 MiB each, 20 MiB total.'});console.error('VES production request failed:',typeof err.code==='string'?err.code:'INTERNAL');return res.status(503).json({error:'Could not confirm enquiry. Retry without editing, or contact us by email.'});});
const server=app.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('VES production server started; enquiries '+(cfg.open?'enabled':'closed')));
server.requestTimeout=30000;server.headersTimeout=15000;
