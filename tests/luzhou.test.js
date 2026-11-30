const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {createRequire}=require('node:module');
const {TILES}=require('../miniprogram/domain/tiles');
const {analyzeHand}=require('../miniprogram/domain/hand');
const {scoreHand}=require('../miniprogram/domain/scoring');
const {analyzeLuzhouHand,scoreLuzhouHand,fanPoints,profile}=require('../miniprogram/domain/luzhou');
const ctx={winType:'discard',opening:'none',finish:'normal',sea:false,declaredReady:false};
const plain='m1 m2 z m4 m5 m6 p1 p2 p3 p7 p8 p9 p5 p5';
const analyze=(hand,melds=[],limit=4)=>analyzeLuzhouHand({concealed:hand.split(' '),melds},limit);
const score=(hand,{melds=[],limit=4,context={},cap=16,openingFan=5}={})=>scoreLuzhouHand(analyze(hand,melds,limit),{...ctx,...context},{cap:String(cap),openingFan});
function page(){const file=path.resolve(__dirname,'../miniprogram/pages/luzhou/luzhou.js');let p;const messages=[];vm.runInNewContext(fs.readFileSync(file,'utf8'),{require:createRequire(file),Page(v){p=v;},wx:{showToast(o){messages.push(o.title);}}});p.setData=function(d,cb){Object.assign(this.data,d);if(cb)cb();};p.messages=messages;return p;}
const event=(key,value)=>({currentTarget:{dataset:{[key]:value}}});
const change=value=>({detail:{value:String(value)}});
test('2、5、10、20分序列；80起限制零番，可由自摸或无鬼满足',()=>{
 assert.deepEqual(Array.from({length:7},(_,i)=>fanPoints(i)),[2,5,10,20,40,80,160]);
 const low=score(plain,{cap:4});assert.equal(low.rawFan,0);assert.equal(low.points,2);
 assert.throws(()=>score(plain,{cap:5}),/至少1番/);
 const self=score(plain,{cap:5,context:{winType:'self'}});assert.equal(self.fan,1);assert.equal(self.points,5);
 const hard=score(plain.replace('z','m3'));assert.equal(hard.fan,1);assert.equal(hard.points,5);assert.ok(hard.lines.some(l=>l.key==='noGhost'));
 assert.equal(score(plain.replace('z','m3'),{context:{winType:'self'}}).points,10);
});
test('鬼补顺子、对子、刻子、七对与龙七对；按代替牌计闺且不重复计根',()=>{
 for(const hand of [plain,'m1 m1 m1 p2 p2 p2 p3 p3 p3 p4 p4 p4 p5 z','m1 m1 m2 m2 m3 z p1 p1 p2 p2 p3 p3 p4 p4'])assert.equal(analyze(hand).status,'winning');
 const dragon=score('m4 m4 m4 z m5 m5 m6 m6 p4 p4 p5 p5 p6 p6');
 assert.equal(dragon.rawFan,3);assert.ok(dragon.lines.some(l=>l.key==='dragonPairs'));assert.ok(!dragon.lines.some(l=>l.key==='root'));
 assert.deepEqual(dragon.substitutions,[{tile:'m4',label:'4万',count:1}]);
 const extra=score('m4 m4 m4 z m5 m5 m5 z p4 p4 p5 p5 p6 p6');assert.equal(extra.rawFan,4);
 assert.equal(extra.lines.find(l=>l.key==='root').fan,1);
});
test('贴鬼碰杠参与结构、清一色、缺门与无鬼判断',()=>{
 const hand='m4 m5 m6 p1 p2 p3 p7 p8 p9 p5 p5';
 const melds=[{type:'kong',tile:'m1',ghosts:2}];
 const scored=score(hand,{melds,context:{winType:'self',finish:'kongDraw'}});
 assert.equal(scored.fan,3); // one root, one kong draw, one self draw
 assert.equal(scored.points,20);assert.ok(!scored.lines.some(l=>l.key==='noGhost'));
 const three=analyze('m4 m5 m6 p1 p2 p3 p7 p8 p9 p5 p5',[{type:'pong',tile:'s1',ghosts:3}]);assert.match(three.error,/缺一门/);
 const pure=score('m4 m5 m6 m2 m3 m4 m7 m8 m9 m5 z',{melds:[{type:'pong',tile:'m1',ghosts:1}]});assert.ok(pure.lines.some(l=>l.key==='pureSuit'));
 assert.equal(analyze('m1 m4 m5 m6 p1 p2 p3 p7 p8 p9 p5',[{type:'kong',tile:'m1',ghosts:1}]).status,'invalid');
});
test('4至32鬼限制含副露；全鬼完成、代替同牌不超四；不修改输入',()=>{
 for(const limit of [4,8,12,16,20,24,28,32])assert.equal(analyze(plain,[],limit).status,'winning');
 assert.equal(analyze(Array(14).fill('z').join(' '),[],12).status,'invalid');
 const input={concealed:Array(14).fill('z'),melds:[]},copy=JSON.stringify(input);
 const start=Date.now(),result=analyzeLuzhouHand(input,32);assert.equal(result.status,'winning');assert.ok(Date.now()-start<1500);
 const best=scoreLuzhouHand(result,{...ctx,winType:'self'},{cap:'16',openingFan:5});assert.equal(best.fan,8);assert.equal(best.points,640);
 assert.ok(result.candidates.every(c=>c.substitutions.every(s=>s.count<=4)));assert.equal(JSON.stringify(input),copy);
 assert.equal(analyze(plain,[],5).status,'invalid');
 assert.equal(analyze(plain,[{type:'pong',tile:'m1',ghosts:-1}]).status,'invalid');
});
test('天地胡默认5番、自定与按封顶；事件冲突和总分封顶',()=>{
 const normal=plain.replace('z','m3');
 assert.equal(score(normal,{context:{winType:'self',opening:'heaven'}}).points,80);
 assert.equal(score(normal,{context:{winType:'self',opening:'earth'},openingFan:6}).points,160);
 assert.equal(score(normal,{context:{winType:'self',opening:'heaven'},cap:4,openingFan:0}).points,40);
 const capped=score('m4 m4 m4 z m5 m5 m5 z m6 m6 m6 z m7 m7',{context:{winType:'self'},cap:4});assert.ok(capped.rawFan>4);assert.equal(capped.points,40);
 assert.throws(()=>score(plain,{context:{finish:'kongDraw'}}),/杠上花/);
 assert.throws(()=>score(plain,{context:{winType:'self',finish:'robKong'}}),/点炮/);
 assert.throws(()=>score(normal,{context:{winType:'self',opening:'heaven',sea:true}}),/天地胡/);
 for(const args of [{cap:0},{cap:17},{openingFan:-1},{openingFan:''}])assert.throws(()=>score(normal,args));
});
test('1、2鬼的最高番与独立穷举代替一致（含鬼凑闺、七对、将对、幺九）',()=>{
 const hands=[plain,'m1 m1 m1 z m2 m2 m3 m3 p1 p1 p2 p2 p3 p3','m2 m2 z m5 m5 z p2 p2 p2 p8 p8 p8 p5 p5','m1 m2 z m7 m8 m9 p1 p2 p3 p9 p9 z p1 p1','m4 m4 m4 z m5 m5 m5 z p4 p4 p5 p5 p6 p6','m1 m1 m2 m2 m3 m3 m4 m4 m5 m5 m6 z m7 z'];
 for(const hand of hands) {
   const tiles=hand.split(' '),ghosts=tiles.map((t,i)=>t==='z'?i:-1).filter(i=>i>=0);let max=-1;
   function fill(depth){if(depth===ghosts.length){const a=analyzeHand({concealed:tiles,melds:[]});if(a.status==='winning')max=Math.max(max,scoreHand(a,profile,{...ctx,winType:'self'},{base:'1',multiplier:'1',cap:'16'}).rawFan);return;}for(const t of TILES){tiles[ghosts[depth]]=t;fill(depth+1);}}
   fill(0);assert.equal(score(hand,{context:{winType:'self'}}).rawFan,max,hand);
 }
});
test('页面红中数量、贴鬼碰杠与退回保留真实实体牌；自定天地胡、清空结果',()=>{
 const p=page();assert.equal(p.data.palette.length,28);assert.equal(p.data.cap,'4');
 for(let i=0;i<5;i++)p.addTile(event('id','z'));assert.equal(p.data.count,4);
 p.changeGhostLimit(change(7));p.addTile(event('id','z'));assert.equal(p.data.ghostLimit,32);assert.equal(p.data.count,5);
 p.changeGhostLimit(change(0));assert.equal(p.data.ghostLimit,32);assert.match(p.messages.at(-1),/超过/);
 p.updateHand(['m1','m1','z','p2','p3','p4']);p.selectTile(event('index',0));p.changeMeldGhosts(change(1));p.makeMeld(event('type','pong'));
 assert.equal(p.data.melds[0].ghosts,1);assert.equal(p.data.melds[0].tiles.filter(t=>t.label==='红中').length,1);assert.equal(p.data.hand.length,3);
 p.restoreMeld(event('index',0));assert.equal(p.data.hand.filter(t=>t==='m1').length,2);assert.equal(p.data.hand.filter(t=>t==='z').length,1);
 p.updateHand(plain.split(' '));p.calculate();assert.equal(p.data.scoring.points,2);
 p.changeCap(change(4));p.calculate();assert.equal(p.data.scoring,null);assert.match(p.data.result,/至少1番/);
 p.choose({currentTarget:{dataset:{key:'winIndex',value:1}}});p.calculate();assert.equal(p.data.scoring.points,5);assert.equal(p.data.scoring.exponent,0);
 p.changeOpeningFan(change(6));assert.equal(p.data.scoring,null);assert.equal(p.data.ruleFields.find(f=>f.key==='heaven').value,'6');
 p.clear();assert.equal(p.data.count,0);assert.equal(p.data.scoring,null);
});
test('纯鬼副露可指定代替牌，转杠补牌与退回鬼数量不丢失',()=>{
 const p=page();p.updateHand(['z','z','z','z','m2','m3','m4','p1','p2','p3','p7','p8','p9','p5']);
 p.selectTile(event('index',0));p.changeGhostTarget(change(0));p.changeMeldGhosts(change(4));p.makeMeld(event('type','kong'));
 assert.equal(p.data.melds[0].tile,'m1');assert.equal(p.data.melds[0].ghosts,4);assert.equal(p.data.count,10);
 p.addTile(event('id','p5'));p.calculate();assert.equal(p.data.scoring.ghostTotal,4);
 p.restoreMeld(event('index',0));assert.equal(p.data.count,15);assert.equal(p.data.hand.filter(t=>t==='z').length,4);
});
test('泸州默认关闭金钩钓和海底：四副露按对对胡计，隐藏入口且拒绝海底加番',()=>{
 assert.equal(profile.optional.goldenHook,false);
 assert.equal(profile.optional.sea,false);
 const r=score('p5 p5',{melds:['m1','m3','p3','p7'].map(tile=>({type:'pong',tile}))});
 assert.equal(r.rawFan,2); // 对对胡1番 + 无鬼1番
 assert.ok(!r.lines.some(l=>l.key==='goldenHook'));
 assert.throws(()=>score(plain,{context:{sea:true}}),/启用海底/);
 const p=page();assert.ok(!p.data.ruleFields.some(f=>['goldenHook','sea'].includes(f.key)));
 p.toggleEvent(event('key','sea'));assert.equal(p.data.sea,false);
});
