// One bounded cron invocation. Never writes credentials or message content to logs.
import {workerConfig,createOutboxStore,runOnce} from './notification-worker.mjs';
import {createPool} from 'mysql2/promise';
import nodemailer from 'nodemailer';
import {productionEnvironment} from './production-config.mjs';

async function main(){
  const env=productionEnvironment(process.env);
  const cfg=workerConfig(env);
  if(!cfg){console.log('VES email disabled');return;}
  const pool=createPool({host:env.DB_HOST,port:Number(env.DB_PORT||3306),user:env.DB_USER,password:env.DB_PASSWORD,database:env.DB_NAME,connectionLimit:1,queueLimit:1,connectTimeout:5000,charset:'utf8mb4',timezone:'Z'});
  const transport=nodemailer.createTransport({host:'smtp.hostinger.com',port:465,secure:true,auth:{user:env.VES_SMTP_USER,pass:env.VES_SMTP_PASSWORD},tls:{rejectUnauthorized:true,minVersion:'TLSv1.2'},connectionTimeout:5000,greetingTimeout:5000,socketTimeout:10000,disableFileAccess:true,disableUrlAccess:true});
  // Hard deadline shorter than the lease. Interrupted sends are reconciled, not resent.
  const deadline=setTimeout(()=>{console.error('VES email deadline; reconcile any active lease');process.exit(1);},45000);
  try{const result=await runOnce({env,store:createOutboxStore(pool,cfg.min,cfg.mail.mode),transport});console.log('VES email '+result.state);}
  finally{clearTimeout(deadline);transport.close();await pool.end();}
}
main().catch(()=>{console.error('VES email worker failed; review private configuration or delivery state');process.exitCode=1;});
