const LEAGUES={epl:'eng.1',laliga:'esp.1',seriea:'ita.1',bundesliga:'ger.1',ligue1:'fra.1',ucl:'uefa.champions',mls:'usa.1'};
const reply=(data,statusCode=200)=>({statusCode,headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Cache-Control':'public,max-age=180'},body:JSON.stringify(data)});
const date8=d=>d.toISOString().slice(0,10).replaceAll('-','');
async function fetchData(url){const r=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(3500)});if(!r.ok)throw Error(`ESPN HTTP ${r.status}: ${new URL(url).pathname}${new URL(url).search}`);return r.json()}
function score(c){const x=c?.score;const v=Number(typeof x==='object'?(x.value??x.displayValue):x);return x==null||x===''||!Number.isFinite(v)?null:v}
function parse(e){const c=e.competitions?.[0]?.competitors||[];const h=c.find(x=>x.homeAway==='home'),a=c.find(x=>x.homeAway==='away');if(!h||!a)return null;return {id:String(e.id),date:e.date,completed:!!(e.status?.type?.completed||e.status?.type?.state==='post'),home:{id:String(h.team?.id||''),name:h.team?.displayName||h.team?.name||'Home',score:score(h)},away:{id:String(a.team?.id||''),name:a.team?.displayName||a.team?.name||'Away',score:score(a)}}}
const base=league=>`https://site.api.espn.com/apis/site/v2/sports/soccer/${LEAGUES[league]}`;
async function scoreboard(league,dates){const d=await get(`${base(league)}/scoreboard?dates=${dates}`);return (d.events||[]).map(parse).filter(Boolean)}
// Single-date scoreboards avoid the rejected range requests.
export const handler=async event=>{try{
 const q=event.queryStringParameters||{},league=q.league||'epl',date=/^\d{8}$/.test(q.date||'')?q.date:date8(new Date());
 if(!LEAGUES[league])return reply({error:'Unknown league'},400);
 if(q.action==='schedule')return reply({league,date,events:await scoreboard(league,date)});
 if(!['training','history'].includes(q.action))return reply({error:'Unknown action'},400);
 const cutoff=new Date(`${date.slice(0,4)}-${date.slice(4,6)}-${date.slice(6)}T00:00:00Z`);
 if(!Number.isFinite(+cutoff))return reply({error:'Invalid date'},400);
 const offset=Math.max(0,Math.min(447,Math.floor(Number(q.offset)||0)));
 const days=Math.max(1,Math.min(14,Math.floor(Number(q.days)||14),448-offset));
 const dates=Array.from({length:days},(_,i)=>{const d=new Date(cutoff);d.setUTCDate(d.getUTCDate()-1-offset-i);return date8(d)});
 const rows=await Promise.allSettled(dates.map(d=>scoreboard(league,d)));
 const errors=rows.filter(r=>r.status==='rejected').map(r=>String(r.reason?.message||r.reason));
 let games=[...new Map(rows.flatMap(r=>r.status==='fulfilled'?r.value:[]).filter(e=>e.completed&&e.home.id&&e.away.id&&new Date(e.date)<cutoff&&e.home.score!==null&&e.away.score!==null).map(e=>[e.id,e])).values()];
 if(q.action==='history')games=games.filter(e=>e.home.id===q.team||e.away.id===q.team).sort((a,b)=>new Date(b.date)-new Date(a.date)).slice(0,Number(q.count)||10);
 return reply({games,failed:errors.length,diagnostics:errors.slice(0,5),source:'ESPN daily scoreboards',offset,days});
}catch(err){return reply({error:String(err.message||err)},502)}};

const cacheV9=new Map(),pendingV9=new Map();async function get(url){const h=cacheV9.get(url);if(h&&Date.now()-h.t<300000)return h.data;if(pendingV9.has(url))return pendingV9.get(url);const p=fetchData(url).then(data=>{if(cacheV9.size>1000)cacheV9.clear();cacheV9.set(url,{t:Date.now(),data});return data}).finally(()=>pendingV9.delete(url));pendingV9.set(url,p);return p;}
