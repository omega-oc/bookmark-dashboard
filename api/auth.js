const {authorize,session,equal}=require('../lib/session');
module.exports=async(req,res)=>{
  if(!authorize(req,res,true))return;
  if(req.method==='DELETE')session(res,0);
  else if(req.method==='POST'){
    const password=req.body?.password;
    if(typeof password!=='string'||!equal(password,process.env.DASHBOARD_PASSWORD)){
      await new Promise(resolve=>setTimeout(resolve,750));
      return res.status(401).json({error:'Incorrect password.'});
    }
    session(res,43200);
  }else return res.status(405).end();
  res.json({ok:true});
};
