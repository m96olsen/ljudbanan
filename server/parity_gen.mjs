// Genererar slumpade fall med JS-modellen; skriver JSON till stdout för PHP att jämföra.
import { createRequire } from 'node:module';
const BM = createRequire(import.meta.url)('../public/assets/modell.js');
const G = ['G1','G2','G3','G4','G5'], MARK = ['A','B','C','D','E','F'];
let seed = 12345; const rnd = () => (seed = (seed*1103515245+12345)&0x7fffffff) / 0x7fffffff;
const cases = [];
for (let i=0;i<400;i++){
  const v=[0,1,2,3,4].map(()=>Math.round(80+rnd()*40));
  const g=G[Math.floor(rnd()*5)], alfa=rnd()*220-20, d=Math.round(20+rnd()*3200);
  const h=rnd()*8, he=rnd()*12-2, ltot=Math.round(rnd()*260), mark=MARK[Math.floor(rnd()*6)];
  const r=BM.lm(v,g,alfa,d,h,he,ltot,mark);
  cases.push({t:'lm',in:{v,g,alfa,d,h,he,ltot,mark},out:{L1:r.L1,D2:r.D2,S:r.S,M:r.M,V:r.V,D3:r.D3,LM:r.LM,tak:r.tak,kurvaSkarm:r.kurvaSkarm,kurvaVeg:r.kurvaVeg}});
}
for (let i=0;i<150;i++){
  const n=3+Math.floor(rnd()*20), d=Math.round(60+rnd()*2500);
  const s=[...Array(n+1)].map((_,k)=>d*k/n);
  const z=s.map(()=>rnd()*30);
  const hasTopp=rnd()<0.6;
  const topp=hasTopp? s.map((_,k)=> rnd()<0.3?null: z[k]+rnd()*25) : null;
  const hk=1+rnd()*2, hm=1+rnd()*2;
  const p=BM.profil(s,z,topp,hk,hm);
  cases.push({t:'profil',in:{s,z,topp,hk,hm},out:{d:p.d,he:p.he,h:p.h,d1:p.d1,d2:p.d2,idx:p.idx,ltot:p.ltot,bana:p.bana,sikt:p.sikt}});
}
process.stdout.write(JSON.stringify(cases));
