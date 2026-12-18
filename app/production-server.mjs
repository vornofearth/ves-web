import mysql from 'mysql2/promise';
import {productionConfig,productionEnvironment} from './production-config.mjs';
import {createProductionApp} from './production-app.mjs';
const env=productionEnvironment(process.env);
const cfg=productionConfig(env);
const pool=cfg.dbReady?mysql.createPool({host:process.env.DB_HOST,port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:process.env.DB_NAME,connectionLimit:3,queueLimit:10,charset:'utf8mb4',timezone:'Z'}):null;
const app=createProductionApp({cfg,env,pool});
const server=app.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('VES production server started; enquiries '+(cfg.open?'enabled':'closed')));
server.requestTimeout=30000;server.headersTimeout=15000;
