export function productionConfig(env){
  const mode=env.VES_MODE||'production';
  if(mode!=='production')throw Error('Production entry point requires production mode');
  const origin='https://vaughnelectrical.com.au';
  const dbReady=env.DB_NAME==='u752325701_ves_prod'&&env.DB_USER==='u752325701_ves_prod'&&!!env.DB_PASSWORD&&!!env.DB_HOST;
  const open=dbReady&&env.VES_ACCEPT_ENQUIRIES==='yes'&&env.VES_EMAIL_ENABLED==='yes'&&env.VES_EMAIL_FROM==='hello@vaughnelectrical.com.au'&&env.VES_EMAIL_TEST_TO==='hello@vaughnelectrical.com.au'&&env.VES_SMTP_USER==='hello@vaughnelectrical.com.au'&&!!env.VES_SMTP_PASSWORD&&env.VES_EMAIL_MIN_OUTBOX_ID==='1';
  return {mode,origin,dbReady,open};
}
