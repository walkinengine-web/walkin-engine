const fs=require('fs'),path=require('path');
const env={};for(const l of fs.readFileSync('.env','utf8').split(/\r?\n/)){const m=l.match(/^([A-Z0-9_]+)=(.*)$/);if(m)env[m[1]]=m[2].replace(/^"|"$/g,'').trim();}
const jwt=require(path.join(__dirname,'..','node_modules','jsonwebtoken'));
const {PrismaClient}=require(path.join(__dirname,'..','node_modules','@prisma/client'));
process.env.DATABASE_URL=env.DATABASE_URL;
const TENANT=process.argv[2]||'cmwj3dfqu0005fduaic1tcekr', BIZ=process.argv[3]||'cmwj3dfrr000bfduauq62m7f2';
(async()=>{
  const p=new PrismaClient();
  const u=await p.user.findFirst({where:{tenantId:TENANT,role:'TENANT_ADMIN'},select:{id:true}});
  await p.$disconnect();
  const token=jwt.sign({sub:u.id,role:'TENANT_ADMIN',tenantId:TENANT},env.AUTH_SECRET,{expiresIn:'1h'});
  const r=await fetch('http://localhost:3001/autopilot/gbp-cycle/'+BIZ,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:'{}'});
  const j=await r.json();
  if(r.status>=400){console.log('API ERR',r.status,JSON.stringify(j).slice(0,300));process.exit(1);}
  console.log('=== FULL AUTONOMOUS GBP CYCLE (real data) ===');
  console.log('location:',j.location.source,j.location.city||'','('+j.location.latitude+','+j.location.longitude+')');
  console.log('keywords: total',j.keywords.total,'seeded',j.keywords.seeded,'checked',j.keywords.checked,'OBSERVED',j.keywords.observed,'NOT_FOUND',j.keywords.notFound,'ERR',j.keywords.errors);
  j.keywords.ranks.forEach(k=>console.log('   -',JSON.stringify(k.term).slice(0,45),'->',k.status,k.position?('#'+k.position):'',(k.error||'').slice(0,60)));
  console.log('profile:',j.profile.status,'score:',j.profile.completionScore,j.profile.error||'');
  console.log('health:',j.health.status,'score:',j.health.overallScore);
  console.log('open recommendations:',j.openRecommendations);
})().catch(e=>{console.error('ERR',e.message);process.exit(1);});
