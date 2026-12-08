const fs=require('fs'),path=require('path');
const env={};for(const l of fs.readFileSync('.env','utf8').split(/\r?\n/)){const m=l.match(/^([A-Z0-9_]+)=(.*)$/);if(m)env[m[1]]=m[2].replace(/^"|"$/g,'').trim();}
const jwt=require(path.join(__dirname,'..','node_modules','jsonwebtoken'));
process.env.DATABASE_URL=env.DATABASE_URL;
const {PrismaClient}=require(path.join(__dirname,'..','node_modules','@prisma/client'));
const token=jwt.sign({sub:'cmwj9q84v004wvxcpnjtf2yb1',role:'TENANT_ADMIN',tenantId:'cmwj9q81w004uvxcpjlwhyugh'},env.AUTH_SECRET,{expiresIn:'1h'});
(async()=>{
  const p=new PrismaClient();
  const kw=await p.keyword.findFirst({where:{businessId:'cmwj9r56k0050vxcpr2l8wsne'},orderBy:{createdAt:'desc'}});
  await p.$disconnect();
  // Search "pet shop" around Delhi, tracking "Samaria Pet Shop" by NAME at each cell.
  const r=await fetch('http://localhost:3001/gbp-audit/geo-grid/cmwj9r56k0050vxcpr2l8wsne',{
    method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify({keywordId:kw.id,keywordTerm:'pet shop',center:{latitude:28.52,longitude:77.22},gridSize:3,checkDepth:10,targetName:'Samaria Pet Shop'}),
  });
  const j=await r.json();
  console.log('keyword:',kw.id,'| grid:',j.status,'observed',j.observedCells,'/',j.totalCells,'| provider:',j.cells[0]&&j.cells[0].provider);
  j.cells.forEach(c=>console.log(`  @ ${c.latitude},${c.longitude} -> ${c.status} position=${c.position} notFound=${c.notFound}`));
  const hit=j.cells.find(c=>c.position!=null);
  console.log(hit?`REAL HIT: "Samaria Pet Shop" observed at position #${hit.position} near ${hit.latitude},${hit.longitude}`:'No cell observed the target within depth (all honest NOT_FOUND).');
})().catch(e=>{console.error('ERR',e.message);process.exit(1);});
