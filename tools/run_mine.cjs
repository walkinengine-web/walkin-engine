// The user's OWN GBP rank check: "Dream Tails Pet Shop & Spa" (Amritsar),
// searching "pet shop" from their real location.
const fs=require('fs'),path=require('path');
const env={};for(const l of fs.readFileSync('.env','utf8').split(/\r?\n/)){const m=l.match(/^([A-Z0-9_]+)=(.*)$/);if(m)env[m[1]]=m[2].replace(/^"|"$/g,'').trim();}
const jwt=require(path.join(__dirname,'..','node_modules','jsonwebtoken'));
const token=jwt.sign({sub:'cmwj9q84v004wvxcpnjtf2yb1',role:'TENANT_ADMIN',tenantId:'cmwj9q81w004uvxcpjlwhyugh'},env.AUTH_SECRET,{expiresIn:'1h'});
(async()=>{
  const term=process.argv[2]||'pet shop in amritsar';
  const r=await fetch('http://localhost:3001/seo/local-rank/check/cmwj9r56k0050vxcpr2l8wsne',{
    method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify({term,targetNames:['Dream Tails Pet Shop & Spa','Dream Tails'],center:{latitude:30.6608,longitude:76.8621},depth:20}),
  });
  const j=await r.json();
  if(r.status>=400){console.log('API ERR',r.status,JSON.stringify(j).slice(0,300));process.exit(1);}
  console.log('### Aapki GBP ka REAL local rank (live Google Maps, abhi abhi)');
  console.log('Search :',j.searchQuery,'| center: aapki store (30.6608, 76.8621) = Zirakpur');
  console.log('Status :',j.status,'| Rank :', j.position?('#'+j.position):'(top-20 mein nahi mili)','| Depth :',j.checkDepth);
  if(j.matchedName)console.log('Matched listing :',j.matchedName);
  if(j.error)console.log('Note:',j.error);
  console.log('--- top 15 real results ---');
  (j.results||[]).slice(0,15).forEach(it=>console.log(`  #${it.rank}  ${it.name}  ${it.rating!=null?'★'+it.rating:''} (${it.reviewCount??'-'})${it.name.includes('Dream Tails')?'  <== AAPKI LISTING':''}`));
  console.log('snapshotId:',j.snapshotId);
})().catch(e=>{console.error('ERR',e.message);process.exit(1);});
