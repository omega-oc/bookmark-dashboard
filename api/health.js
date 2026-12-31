const {authorize}=require('../lib/session');
const {lookup}=require('node:dns').promises;
const {BlockList}=require('node:net');
const https=require('node:https');
const http=require('node:http');
const denied=new BlockList();
for(const cidr of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16','172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16','198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']){
  const [ip,bits]=cidr.split('/');
  denied.addSubnet(ip,Number(bits));
}
module.exports=async(req,res)=>{
  if(!authorize(req,res))return;
  if(req.method!=='POST')return res.status(405).end();
  const unknown=()=>res.json({status:0});
  try{
    const u=new URL(req.body.url);
    if(!['https:','http:'].includes(u.protocol)||u.port||u.username||u.password||u.hostname.includes(':'))return unknown();
    const {address}=await lookup(u.hostname,{family:4});
    if(denied.check(address))return unknown();
    // Pin the validated address and never follow redirects.
    const status=await new Promise((resolve,reject)=>{
      const client=u.protocol==='https:'?https:http;
      const request=client.request(u,{method:'HEAD',agent:false,family:4,
        lookup:(_host,_options,done)=>done(null,address,4),
        signal:AbortSignal.timeout(7000)},response=>{
          response.destroy();
          resolve(response.statusCode);
        });
      request.on('error',reject);
      request.end();
    });
    res.json({status});
  }catch{return unknown()}
};
