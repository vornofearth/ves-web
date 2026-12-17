import {createHash} from 'node:crypto';
export class InputError extends Error {}
export const categories = new Set(['electrical','maintenance','equipment','technical','other']);
export function validate(body) {
  const value = (key,max,optional=false) => {
    const raw = body[key];
    if (optional && (raw === undefined || raw === '')) return '';
    if (typeof raw !== 'string') throw new InputError('Invalid ' + key + '.');
    const v=raw.trim();
    if ((!v && !optional) || v.length>max || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(v)) throw new InputError('Check ' + key + '.');
    return v;
  };
  const requestId=value('requestId',36);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) throw new InputError('Invalid request identifier.');
  const customer=value('customer',120), telephone=value('telephone',40), email=value('email',254,true), location=value('location',120), category=value('category',32), description=value('description',3000);
  const digits=telephone.replace(/\D/g,'');
  if (!/^[+\d\s().-]+$/.test(telephone) || digits.length<8 || digits.length>15) throw new InputError('Check telephone.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new InputError('Check email.');
  if (!categories.has(category)) throw new InputError('Invalid work category.');
  if (body.acknowledgement !== 'yes') throw new InputError('Privacy acknowledgement required.');
  return {requestId:requestId.toLowerCase(),customer,telephone,email,location,category,description};
}
export function referenceYear(date=new Date()) {
  return Number(new Intl.DateTimeFormat('en-AU',{year:'numeric',timeZone:'Australia/Sydney'}).format(date));
}
export function reference(year,number,mode='staging') {
  if (!Number.isSafeInteger(year)||year<2000||year>9999||!Number.isSafeInteger(number)||number<1) throw Error('Invalid sequence');
  if(!['production','staging'].includes(mode))throw Error('Invalid mode');
  return (mode==='production'?'VES-':'TEST-VES-')+year+'-'+String(number).padStart(6,'0');
}
export function sha256(data) { return createHash('sha256').update(data).digest('hex'); }
export function requestHash(details, originalHashes) {
  return sha256(JSON.stringify([details.customer,details.telephone,details.email,details.location,details.category,details.description,originalHashes]));
}
