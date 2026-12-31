module.exports=function githubClient(){
  const {GITHUB_TOKEN:token,GITHUB_OWNER:owner,GITHUB_DATA_REPO:repo}=process.env;
  if(!token||!owner||!repo)return null;
  const root='https://api.github.com/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(repo);
  function github(path,options={}){
    return fetch(root+path,{...options,redirect:'error',signal:AbortSignal.timeout(9000),
      headers:{Authorization:'Bearer '+token,Accept:path.startsWith('/contents/')&&!options.method?'application/vnd.github.object+json':'application/vnd.github+json','User-Agent':'Out Book','Content-Type':'application/json'}});
  }
  return github;
};
