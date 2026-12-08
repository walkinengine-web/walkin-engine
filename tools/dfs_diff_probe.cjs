const fs=require('fs'),path=require('path');
const env={};
for(const l of fs.readFileSync(path.join(__dirname,'..','.env'),'utf8').split(/\r?\n/)){const m=l.match(/^([A-Z0-9_]+)=(.*)$/);if(m)env[m[1]]=m[2];}
const login=env.DATAFORSEO_LOGIN, pw=env.DATAFORSEO_PASSWORD;
function auth(u,p){return 'Basic '+Buffer.from(u+':'+p).toString('base64');}
(async()=>{
  const cases=[
    ['real creds, /v3/account (no slash)', auth(login,pw), 'https://api.dataforseo.com/v3/account'],
    ['real creds, /v3/account/ (slash)',    auth(login,pw), 'https://api.dataforseo.com/v3/account/'],
    ['bogus login',                          auth('nonexistent-login-xyz','nope'), 'https://api.dataforseo.com/v3/account/'],
    ['no auth header',                        '', 'https://api.dataforseo.com/v3/account/'],
  ];
  for(const [label,h,u] of cases){
    try{
      const r=await fetch(u,{method:'GET',headers:h?{Authorization:h}:{}});
      const t=await r.text();
      console.log(label,'=> HTTP',r.status,'|',t.slice(0,160).replace(/\s+/,' '));
    }catch(e){console.log(label,'=> ERR',e.message);}
  }
})();
