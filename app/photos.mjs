import sharp from 'sharp';
import {sha256,InputError} from './validation.mjs';
export const MAX_FILES=5, MAX_FILE_BYTES=5*1024*1024, MAX_TOTAL_BYTES=20*1024*1024, MAX_STORED_BYTES=3*1024*1024, MAX_PIXELS=40000000;
export const PHOTO_QUOTA_BYTES=512*1024*1024;
export const PHOTO_BUCKET='ves-private-db-v1';
sharp.cache(false);
sharp.concurrency(1);
export async function preparePhotos(files=[]){
 if(!Array.isArray(files)||files.length>MAX_FILES)throw new InputError('Choose up to five photographs.');
 let total=0;
 const results=[];
 for(const file of files){
  if(!Buffer.isBuffer(file.buffer)||file.buffer.length<1||file.buffer.length>MAX_FILE_BYTES)throw new InputError('Each photograph must be no larger than 5 MiB.');
  total+=file.buffer.length;if(total>MAX_TOTAL_BYTES)throw new InputError('Total photographs must be no larger than 20 MiB.');
  const source=file.buffer;
  const jpeg=source.length>=3&&source[0]===255&&source[1]===216&&source[2]===255;
  const png=source.length>=8&&source.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const webp=source.length>=12&&source.toString('ascii',0,4)==='RIFF'&&source.toString('ascii',8,12)==='WEBP';
  if(!jpeg&&!png&&!webp)throw new InputError('Use a valid JPEG, PNG or WebP photograph.');
  try{
   // Decode only the permitted raster formats, irrespective of extension or claimed MIME.
   const input=sharp(source,{limitInputPixels:MAX_PIXELS,failOn:'error',animated:false});
   const m=await input.metadata();
   if(!['jpeg','png','webp'].includes(m.format)||!m.width||!m.height||m.width*m.height>MAX_PIXELS||(m.pages||1)>1)throw Error('Invalid photo format');
   const data=await input.rotate().resize({width:2400,height:2400,fit:'inside',withoutEnlargement:true}).flatten({background:'#ffffff'}).jpeg({quality:86,mozjpeg:true}).toBuffer();
   if(!data.length||data.length>MAX_STORED_BYTES)throw Error('Image too large after processing');
   results.push({sourceHash:sha256(source),sha256:sha256(data),data});
  }catch{throw new InputError('Use a valid still JPEG, PNG or WebP photograph (up to 40 megapixels).');}
 }
 return results;
}
export async function persistPhotos(conn,id,photos){
 if(!photos.length)return;
 const bytes=photos.reduce((sum,p)=>sum+p.data.length,0);
 const [quota]=await conn.execute('UPDATE ves_photo_quota SET used_bytes=used_bytes+? WHERE id=1 AND used_bytes+?<=?',[bytes,bytes,PHOTO_QUOTA_BYTES]);
 if(quota.affectedRows!==1)throw new InputError('Photograph storage is temporarily unavailable. Please submit without images or contact VES.');
 for(const [i,p] of photos.entries()){
  const key=String(id)+'/'+String(i+1);
  const [row]=await conn.execute("INSERT INTO ves_photos(enquiry_id,position,content_type,content_sha256,byte_length,storage_bucket,object_key,storage_status,created_at,verified_at) VALUES (?,?,'image/jpeg',?,?,?,?, 'verified',UTC_TIMESTAMP(6),UTC_TIMESTAMP(6))",[id,i+1,p.sha256,p.data.length,PHOTO_BUCKET,key]);
  await conn.execute('INSERT INTO ves_photo_blobs(photo_id,image_bytes) VALUES (?,?)',[row.insertId,p.data]);
 }
}
export function verifiedPhoto(row){
 if(!row||row.content_type!=='image/jpeg'||row.storage_status!=='verified'||row.storage_bucket!==PHOTO_BUCKET||!Buffer.isBuffer(row.image_bytes)||row.image_bytes.length!==Number(row.byte_length)||row.image_bytes.length>MAX_STORED_BYTES||sha256(row.image_bytes)!==row.content_sha256)return null;
 return row.image_bytes;
}
