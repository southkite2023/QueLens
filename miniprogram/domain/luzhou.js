const { TILES, indexOf, label } = require('./tiles');
const { analyzeHand } = require('./hand');
const { scoreHand } = require('./scoring');
const chengdu = require('./rules');
const GHOST = 'z';
const GHOST_COUNTS = [4,8,12,16,20,24,28,32];
const profile = {
  ...chengdu, id:'luzhou-reference-v1', name:'泸州鬼麻将参考场规',
  events:{...chengdu.events,kongDraw:1},
  optional:{...chengdu.optional,goldenHook:false,sea:false},
  sources:[
    {title:'悠游侠：泸州麻将番数规则详解（存在不同口径，以本桌约定为准）',url:'https://m.sohu.com/a/256022993_100204787/'},
    {title:'悠游侠：泸州麻将术语解析（贴鬼碰杠、鬼凑闺）',url:'https://www.sohu.com/a/256016567_100204787'}
  ]
};
function validate(input, ghostLimit) {
  if (!GHOST_COUNTS.includes(ghostLimit)) return '鬼牌总数须选4至32张（每档4张）';
  if (!input || !Array.isArray(input.concealed) || !Array.isArray(input.melds)) return '手牌格式不正确';
  if (input.melds.length>4) return '最多四组碰杠';
  if (input.concealed.length!==14-input.melds.length*3) return '手牌数量与碰杠不匹配';
  const natural=Array(27).fill(0),fixed=Array(27).fill(0);
  let ghosts=0;
  for(const tile of input.concealed) {
    if(tile===GHOST) ghosts++;
    else { const i=indexOf(tile); if(i<0)return '仅支持万、筒、条与红中（鬼）'; natural[i]++; }
  }
  for(const m of input.melds) {
    if(!m || !['pong','kong'].includes(m.type) || indexOf(m.tile)<0)return '碰杠须指定所代表的万、筒、条牌';
    const size=m.type==='kong'?4:3,g=m.ghosts===undefined?0:m.ghosts;
    if(!Number.isInteger(g)||g<0||g>size)return '碰杠中的鬼牌数量无效';
    fixed[indexOf(m.tile)]+=size;
    ghosts+=g;
    natural[indexOf(m.tile)]+=size-g;
  }
  if(ghosts>ghostLimit)return '手牌与碰杠中的鬼超过本桌鬼牌总数';
  if(natural.some(n=>n>4))return '同一种数牌不能超过四张（含碰杠）';
  const concealed=Array(27).fill(0);
  input.concealed.filter(t=>t!==GHOST).forEach(t=>concealed[indexOf(t)]++);
  if(fixed.some((n,i)=>n+concealed[i]>4))return '鬼代替后，同一种牌也不能超过四张（含碰杠）';
  if([0,1,2].every(s=>natural.slice(s*9,s*9+9).some(Boolean)||fixed.slice(s*9,s*9+9).some(Boolean)))return '胡牌时须缺一门，请检查手牌与明牌';
  return null;
}
// Rank-by-rank dynamic programming: carry the two unfinished sequence counts.
// Each state retains the completion with most roots, rather than enumerating 27^ghosts assignments.
function complete(natural, fixed, ghosts, meldCount, mask, kind) {
  const groupsNeeded=4-meldCount, memo=new Map();
  function solve(i,prev,older,pair,groups,used) {
    if(i===27)return !prev&&!older&&pair===1&&groups===groupsNeeded&&used===ghosts?{roots:0,counts:[]}:null;
    const key=[i,prev,older,pair,groups,used].join(',');
    if(memo.has(key))return memo.get(key);
    const rank=i%9,allowed=Boolean(mask&(1<<Math.floor(i/9)));
    if(!allowed&&(natural[i]||fixed[i]||prev||older)){memo.set(key,null);return null;}
    let best=null;
    const pairAllowed=kind!=='terminals'||rank===0||rank===8;
    const rankAllowed=kind!=='jiang'||[1,4,7].includes(rank);
    for(let p=0;p<=(!pair&&allowed&&pairAllowed&&rankAllowed?1:0);p++) {
      for(let t=0;t<=(allowed&&rankAllowed&&(kind!=='terminals'||rank===0||rank===8)?1:0);t++) {
        const maxSeq=allowed&&rank<=6&&kind!=='triplets'&&kind!=='jiang'&&(kind!=='terminals'||rank===0||rank===6)?groupsNeeded-groups-t:0;
        for(let s=0;s<=maxSeq;s++) {
          if(groups+t+s>groupsNeeded)continue;
          const count=prev+older+p*2+t*3+s,extra=count-natural[i];
          if(extra<0||used+extra>ghosts||count+fixed[i]>4)continue;
          const next=solve(i+1,s,prev,pair+p,groups+t+s,used+extra);
          if(!next)continue;
          const roots=next.roots+(count+fixed[i]===4?1:0);
          if(!best||roots>best.roots)best={roots,counts:[count].concat(next.counts)};
        }
      }
    }
    memo.set(key,best);return best;
  }
  if(kind==='pairs') {
    if(meldCount)return null;
    function pairs(i,used,total) {
      if(i===27)return used===ghosts&&total===14?{roots:0,counts:[]}:null;
      const key=[i,used,total].join(',');if(memo.has(key))return memo.get(key);
      let best=null;
      for(const n of mask&(1<<Math.floor(i/9))?[0,2,4]:[0]) {
        const extra=n-natural[i];if(extra<0||used+extra>ghosts||total+n>14)continue;
        const next=pairs(i+1,used+extra,total+n);if(!next)continue;
        const roots=next.roots+(n===4?1:0);
        if(!best||roots>best.roots)best={roots,counts:[n].concat(next.counts)};
      }
      memo.set(key,best);return best;
    }
    return pairs(0,0,0);
  }
  if(kind==='terminals'&&fixed.some((n,i)=>n&&![0,8].includes(i%9)))return null;
  if(kind==='jiang'&&fixed.some((n,i)=>n&&![1,4,7].includes(i%9)))return null;
  return solve(0,0,0,0,0,0);
}
function analyzeLuzhouHand(input, ghostLimit=4) {
  const error=validate(input,ghostLimit);if(error)return {status:'invalid',error};
  const natural=Array(27).fill(0),fixed=Array(27).fill(0);
  input.concealed.filter(t=>t!==GHOST).forEach(t=>natural[indexOf(t)]++);
  input.melds.forEach(m=>{fixed[indexOf(m.tile)]+=m.type==='kong'?4:3;});
  const ghosts=input.concealed.filter(t=>t===GHOST).length;
  const ghostTotal=ghosts+input.melds.reduce((n,m)=>n+(m.ghosts||0),0);
  const candidates=[],seen=new Set();
  for(const mask of [1,2,4,3,5,6]) {
    if(natural.some((n,i)=>n&&!(mask&(1<<Math.floor(i/9))))||fixed.some((n,i)=>n&&!(mask&(1<<Math.floor(i/9)))))continue;
    for(const kind of ['standard','triplets','terminals','jiang','pairs']) {
      const result=complete(natural,fixed,ghosts,input.melds.length,mask,kind);
      if(!result)continue;
      const key=result.counts.join(',');if(seen.has(key))continue;seen.add(key);
      const resolved=[];result.counts.forEach((n,i)=>{for(let j=0;j<n;j++)resolved.push(TILES[i]);});
      const analysis=analyzeHand({concealed:resolved,melds:input.melds.map(m=>({type:m.type,tile:m.tile}))});
      if(analysis.status!=='winning')continue;
      const substitutions=result.counts.flatMap((n,i)=>n>natural[i]?[{tile:TILES[i],label:label(TILES[i]),count:n-natural[i]}]:[]);
      candidates.push({analysis,substitutions});
    }
  }
  if(!candidates.length)return {status:'not-winning',error:'当前牌型尚未组成胡牌（鬼代替后同牌最多四张）'};
  return {status:'winning',candidates,ghostTotal,melds:input.melds};
}
function fanPoints(fan) { return fan===0?2:5*2**(fan-1); }
function scoreLuzhouHand(result, context, settings) {
  if(result.status!=='winning')return {status:'unavailable'};
  const cap=Number(settings.cap),openingFan=Number(settings.openingFan);
  if(!/^\d{1,2}$/.test(String(settings.cap))||cap<1||cap>16)throw new Error('封顶番数须为1至16的整数');
  if(!/^\d{1,2}$/.test(String(settings.openingFan))||!Number.isInteger(openingFan)||openingFan<0||openingFan>16)throw new Error('天地胡须选按封顶或1至16番');
  const rules={...profile,special:{...profile.special,heaven:openingFan,earth:openingFan},openingMode:openingFan===0?'cap':'fixed',optional:{...profile.optional,declaredReady:true}};
  let best;
  for(const candidate of result.candidates) {
    const scored=scoreHand(candidate.analysis,rules,context,{base:'1',multiplier:'1',cap:String(cap)});
    const noGhost=result.ghostTotal===0&&context.opening==='none';
    const rawFan=scored.rawFan+(noGhost?1:0),fan=Math.min(rawFan,cap);
    const lines=scored.lines.concat(noGhost?[{key:'noGhost',label:'无鬼',fan:1}]:[]);
    const next={...scored,lines,rawFan,fan,baseFan:scored.baseFan+(noGhost?1:0),factor:fanPoints(fan),points:fanPoints(fan),uncappedPoints:fanPoints(rawFan),capPoints:fanPoints(cap),substitutions:candidate.substitutions,ghostTotal:result.ghostTotal};
    if(!best||next.rawFan>best.rawFan)best=next;
  }
  if(cap>=5&&best.rawFan===0)throw new Error('本桌80分及以上封顶，至少1番起胡；可通过无鬼、自摸、闺等加番');
  return best;
}
module.exports={GHOST,GHOST_COUNTS,profile,validate,analyzeLuzhouHand,scoreLuzhouHand,fanPoints};
