import mysql from 'mysql2/promise';
import {productionConfig,productionEnvironment} from './production-config.mjs';
import {createProductionApp} from './production-app.mjs';
const env=productionEnvironment(process.env);
const cfg=productionConfig(env);
const pool=cfg.dbReady?mysql.createPool({host:process.env.DB_HOST,port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:process.env.DB_NAME,connectionLimit:3,queueLimit:10,charset:'utf8mb4',timezone:'Z'}):null;
if(cfg.open){
 try{
  for(const sql of ['SELECT ref_year,next_number FROM ves_counters LIMIT 0','SELECT id,request_hash FROM ves_enquiries LIMIT 0','SELECT id FROM ves_events LIMIT 0','SELECT id,state,lease_token FROM ves_notification_outbox LIMIT 0','SELECT id,content_sha256 FROM ves_photos LIMIT 0','SELECT photo_id,image_bytes FROM ves_photo_blobs LIMIT 0'])await pool.query({sql,timeout:3000});
  if(cfg.photosReady){const [rows]=await pool.query({sql:'SELECT used_bytes FROM ves_photo_quota WHERE id=1',timeout:3000});if(rows.length!==1)throw Error('Photo quota missing');}
 }catch{cfg.open=false;console.error('VES intake closed: database startup check failed');}
}
const app=createProductionApp({cfg,env,pool});
const server=app.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('VES production server started; enquiries '+(cfg.open?'enabled':'closed')));
server.requestTimeout=30000;server.headersTimeout=15000;
