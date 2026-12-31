const {createHmac, timingSafeEqual, createHash} = require('node:crypto');
const digest = value => createHash('sha256').update(value).digest();
const equal = (a,b) => timingSafeEqual(digest(a),digest(b));
const cookie='__Host-linkdeck';
function sign(expires){
  return createHmac('sha256',process.env.SESSION_SECRET)
    .update(expires+'|'+process.env.DASHBOARD_PASSWORD).digest('hex');
}
function session(res,age){
  const expires=String(Date.now()+age*1000);
  res.setHeader('Set-Cookie',cookie+'='+expires+'.'+sign(expires)+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age);
}
function authorize(req,res,login=false){
  res.setHeader('Cache-Control','private, no-store');
  const fail=(code,error)=>{res.status(code).json({error});return false};
  if(!process.env.DASHBOARD_PASSWORD || (process.env.SESSION_SECRET||'').length<32)
    return fail(503,'Configure DASHBOARD_PASSWORD and a SESSION_SECRET of at least 32 characters.');
  if(req.headers['x-linkdeck']!=='1' || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site']!=='same-origin'))
    return fail(403,'Request rejected.');
  if(login)return true;
  const token=(req.headers.cookie||'').split(/; */).find(v=>v.startsWith(cookie+'='));
  const [exp,sig]=token?.slice(cookie.length+1).split('.')||[];
  if(!(Number(exp)>Date.now()) || !sig || !equal(sig,sign(exp)))return fail(401,'Please sign in.');
  return true;
}
module.exports={authorize,session,equal};
