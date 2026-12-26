// Every graphics option, its presets, and how it is applied while the game keeps running
import * as THREE from 'three';
import {Q,texQuality,M} from './mats.js';
import {buildArrays} from './uber.js';
const $=i=>document.getElementById(i);
const BASE={res:1,aa:'taa',ssr:0,rtc:0,mir:0,blob:1,shd:50,shev:1,aoK:.9,blK:.13};
const mk=o=>({...BASE,...o});
export const PRE={
 potato:mk({up:'fsr',upq:.58,sharp:.6,shade:'lite',shadow:'baked',shq:1024,refl:0,ao:0,bloom:0,tex:512,aniso:2,dist:.6,lod:.45,carf:1,cars:9,peds:7,prop:.5,rainq:.3,lights:0,dpr:1.4}),
 low:mk({up:'fsr',upq:.67,sharp:.55,shade:'lite',shadow:'baked',shq:2048,refl:0,ao:0,bloom:0,tex:1024,aniso:4,dist:.8,lod:.6,carf:2,cars:14,peds:12,prop:.8,rainq:.5,lights:0,dpr:1.5}),
 mid:mk({up:'fsr',upq:.67,sharp:.5,shade:'std',shadow:'live',shq:1024,shd:42,shev:2,refl:.25,ao:0,bloom:1,tex:1024,aniso:4,dist:1,lod:.8,carf:4,cars:18,peds:16,prop:1,rainq:.7,lights:1,dpr:1.25}),
 high:mk({mir:1,up:'fsr',upq:.77,sharp:.45,shade:'full',shadow:'live',shq:2048,shd:50,refl:.35,ao:1,bloom:1,tex:2048,aniso:8,dist:1,lod:1,carf:6,cars:22,peds:20,prop:1,rainq:1,lights:2,dpr:1.5}),
 ultra:mk({mir:1,up:'fsr',upq:.77,ssr:1,rtc:1,sharp:.5,shade:'full',shadow:'live',shq:4096,shd:64,refl:.5,ao:1,bloom:1,tex:2048,aniso:16,dist:1.3,lod:1.5,carf:10,cars:28,peds:26,prop:1.5,rainq:1,lights:2,dpr:2}),
 max:mk({mir:1,up:'off',upq:1,sharp:.45,ssr:2,rtc:1,shade:'full',shadow:'live',shq:8192,shd:90,refl:.75,ao:2,bloom:1,tex:2048,aniso:16,dist:1.5,lod:2,carf:20,cars:32,peds:28,prop:2,rainq:1,lights:2,dpr:3})};
// the game never changes picture quality by itself: dyn stays off until the player turns it on
const FREE={dyn:0,dynmin:.7,target:60,cap:0,bright:1,fov:58,sens:1,shake:1,fps:1,vol:.8,vEng:.85,vAmb:.8,vSfx:.85,tips:1,inv:0,fare:1,north:0,nturn:1,nroad:1,nbeep:1,diff:'norm',assist:-1,sensA:.62};
export const S={preset:'high',...PRE.high,...FREE};
export const NAME={potato:'極省',low:'低',mid:'中',high:'高',ultra:'極高',max:'最高',custom:'自訂'};
const ORD=['potato','low','mid','high','ultra','max'];
const o=(...a)=>a.map(x=>Array.isArray(x)?x:[x,x]),pc=v=>Math.round(v*100)+'%';
// [label, key, type, choices, cost for FPS (3 large, 1 small), help]
const UI=[
 ['#','解析度與清晰度',1],
 ['解析度放大','up','sel',o(['off','關閉（原生解析度）'],['fsr','AMD FSR 1.0']),2,'用較低解析度算圖，再用 FSR 放大。FPS 會高很多'],
 ['FSR 模式','fsrm','sel',o(['0.77','超高品質 1.3x'],['0.67','品質 1.5x'],['0.59','平衡 1.7x'],['0.5','效能 2.0x'],['1','原生']),3,''],
 ['算圖比例','upq','rng',[.33,1,.01,pc],3,'放大之前的解析度，想微調時用'],
 ['輸出解析度','res','rng',[.5,1.5,.05,pc],3,'超過 100% 是超取樣，最清楚也最吃力'],
 ['像素密度上限','dpr','rng',[.75,3,.05,v=>v.toFixed(2)+'x'],3,'高解析螢幕和手機適用，超過螢幕本身的密度不會更清楚'],
 ['抗鋸齒','aa','sel',o(['off','關閉'],['fxaa','FXAA（最快）'],['taa','TAA（最穩）'],['msaa','MSAA 4x']),1,''],
 ['銳利度','sharp','rng',[0,1.5,.05,pc],0,''],
 ['#','光影',1],
 ['著色','shade','sel',o(['lite','烘焙（最快）'],['std','標準'],['full','完整（立體路面）']),3,'烘焙模式會關閉倒影和夜間即時燈光'],
 ['陰影類型','shadow','sel',o(['off','關閉'],['baked','烘焙（建築、樹）'],['live','即時（含人和車）']),3,''],
 ['陰影解析度','shq','sel',o(['512','512 模糊'],['1024','1024'],['2048','2048'],['3072','3072'],['4096','4096 銳利'],['8192','8192 最銳利']),2,''],
 ['陰影距離','shd','rng',[20,120,2,v=>v+' 公尺'],2,'拉遠時陰影會變柔，可以同時提高陰影解析度'],
 ['陰影更新','shev','sel',o(['1','每一格'],['2','每 2 格'],['3','每 3 格']),2,''],
 ['車底與腳下陰影','blob','chk',0,1,''],
 ['夜間即時燈光','lights','sel',o(['0','只用烘焙'],['1','少'],['2','多']),2,''],
 ['螢幕空間反射','ssr','sel',o(['0','關閉'],['1','標準'],['2','高']),3,'車漆、玻璃、金屬映出畫面裡的街道'],
 ['車內後照鏡','mir','chk',0,2,'車內視角時，後照鏡即時照出後方車況'],
 ['即時環境反射','rtc','chk',0,3,'車子和玻璃持續更新周圍的倒影，關閉時只在換區域時更新'],
 ['濕地倒影','refl','sel',o(['0','關閉'],['0.25','低'],['0.35','中'],['0.5','高'],['0.75','極高']),3,'下雨和地面濕的時候才看得到'],
 ['環境遮蔽','ao','sel',o(['0','關閉'],['1','標準'],['2','高']),2,'牆角和物體交界的暗部'],
 ['環境遮蔽強度','aoK','rng',[.1,1,.05,pc],0,''],
 ['泛光','bloom','chk',0,1,'燈光和招牌的光暈'],
 ['泛光強度','blK','rng',[.02,.4,.01,v=>pc(v/.13)],0,''],
 ['#','細節與距離',0],
 ['貼圖解析度','tex','sel',o(['256','極低'],['512','低'],['1024','中'],['2048','高']),1,'吃顯示卡記憶體，改變時會花幾秒'],
 ['斜角清晰度','aniso','sel',o(['1','1x'],['2','2x'],['4','4x'],['8','8x'],['16','16x']),1,''],
 ['可視距離','dist','rng',[.4,1.5,.05,pc],2,''],
 ['建築細節距離','lod','rng',[.3,2,.05,pc],2,''],
 ['精細車輛數','carf','rng',[0,20,1,v=>v+' 台'],2,'離你最近的幾台車用完整模型，其他用簡化模型'],
 ['街道小物距離','prop','rng',[0,2,.1,pc],2,''],
 ['車流量','cars','rng',[0,36,1,v=>v+' 輛'],2,''],['行人數量','peds','rng',[0,32,1,v=>v+' 人'],3,''],
 ['雨滴密度','rainq','rng',[0,1,.1,pc],1,''],
 ['#','流暢度',0],
 ['FPS 上限','cap','sel',o(['0','跟螢幕同步'],['30','30'],['40','40'],['45','45'],['60','60'],['75','75'],['90','90'],['120','120'],['144','144'],['165','165'],['240','240']),0,''],
 ['自動調整解析度','dyn','chk',0,0,'預設關閉。開啟後，FPS 不夠時會暫時降低解析度'],
 ['想維持的 FPS','target','sel',o(['30','30'],['45','45'],['60','60'],['90','90'],['120','120']),0,''],
 ['自動最低解析度','dynmin','rng',[.5,1,.05,pc],0,'自動調整最多降到這裡'],
 
 ['畫面亮度','bright','rng',[.6,1.8,.05,pc],0,''],['視野角度','fov','rng',[45,90,1,v=>v+'°'],0,''],
 ['#','鏡頭',0,'game'],['視角靈敏度','sens','rng',[.2,3,.05,v=>v.toFixed(2)],0,''],['瞄準時靈敏度','sensA','rng',[.1,1.5,.02,v=>v.toFixed(2)],0,''],['上下反轉','inv','chk',0,0,''],['鏡頭晃動','shake','rng',[0,1,.1,pc],0,''],
 ['#','畫面資訊',0,'game'],['底部操作提示','tips','chk',0,0,''],['顯示 FPS','fps','chk',0,0,''],
 ['#','地圖與導航',0,'game'],['小地圖方向','north','sel',[[0,'跟著視角轉'],[1,'北方固定朝上']],0,''],['轉彎提示','nturn','chk',0,0,''],['路面導航箭頭','nroad','sel',[[0,'關閉'],[1,'只在轉彎前'],[2,'全程']],0,''],['轉彎提示音','nbeep','chk',0,0,''],
 ['#','遊戲',0,'game'],['戰鬥難度','diff','sel',[['easy','輕鬆'],['norm','普通'],['hard','困難']],0,'影響敵人的準度和傷害'],['瞄準輔助','assist','sel',[[-1,'觸控時開啟'],[0,'關閉'],[1,'開啟']],0,''],['鐵路收車資','fare','chk',0,0,''],
 ['#','音量',0,'snd'],['主音量','vol','rng',[0,1,.05,pc],0,''],['引擎','vEng','rng',[0,1,.05,pc],0,''],['環境、天氣、車流','vAmb','rng',[0,1,.05,pc],0,''],['喇叭與音效','vSfx','rng',[0,1,.05,pc],0,'']];
const NUM=new Set(['assist','north','nroad','ao','ssr','fsrm','target','cap','lights','refl','tex','aniso','shq','shev']);
const LIVE=new Set(['vol','vEng','vAmb','vSfx','tips','bright','fov','sens','sharp','aoK','blK','shake','dynmin','target']);
// options that have no effect right now, with the reason
const LOCK={upq:()=>S.up=='off'&&'FSR 關閉時固定 100%',fsrm:()=>S.up=='off'&&'選 FSR 時才有作用',ssr:()=>S.shade=='lite'&&'著色設為標準以上才有作用',rtc:()=>S.shade=='lite'&&'著色設為標準以上才有作用',shq:()=>S.shadow=='off'&&'陰影已關閉',shd:()=>S.shadow!='live'&&'即時陰影才需要',shev:()=>S.shadow!='live'&&'即時陰影才需要',lights:()=>S.shade=='lite'&&'著色設為標準以上才有作用',refl:()=>S.shade=='lite'&&'著色設為標準以上才有作用',aoK:()=>!S.ao&&'環境遮蔽已關閉',blK:()=>!S.bloom&&'泛光已關閉',target:()=>!S.dyn&&'自動調整解析度開啟時才用到',dynmin:()=>!S.dyn&&'自動調整解析度開啟時才用到'};
const OLD={low:['live',1024,42,2],mid:['live',2048,50,1],high:['live',3072,58,1],ultra:['live',4096,64,1]};
const mkel=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x)e.textContent=x;return e};
const get=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch(e){return null}};
export class Settings{
 constructor(w){this.w=w;this.el={};this.rec='max';const s=get('jpst-gfx');if(s&&s.v==3){const q=OLD[s.shadow];if(q)[s.shadow,s.shq,s.shd,s.shev]=q;this.load(s);this.saved=true}this.slots=get('jpst-gfx-slots')||[];this.build();setInterval(()=>this.stat(),500)}
 load(s){if(s.up=='tsr')s={...s,up:'fsr'};for(const k in S)if(k in s&&typeof s[k]==typeof S[k]&&(typeof s[k]!='number'||isFinite(s[k])))S[k]=s[k]}
 row(host){const r=mkel('div','qrow');r.setAttribute('role','group');r.setAttribute('aria-label','畫質等級');for(const p of ORD){const b=mkel('button','',NAME[p]);b.type='button';b.dataset.p=p;b.onclick=()=>this.put('preset',p);r.append(b)}host.append(r);return r}
 // ‹ value ›  with the full list one click away
 static step(L,on){const b=mkel('div','stp'),l=mkel('button','','‹'),v=mkel('span'),r=mkel('button','','›'),e=mkel('select');l.type=r.type='button';l.tabIndex=r.tabIndex=-1;l.setAttribute('aria-hidden','true');r.setAttribute('aria-hidden','true');for(const[k,x]of L){const q=mkel('option','',x);q.value=k;e.append(q)}const sh=()=>v.textContent=e.selectedOptions[0]?.textContent??'—',go=d=>{const n=e.options.length;if(e.disabled)return;e.selectedIndex=(e.selectedIndex+d+n)%n;sh();on(e.value)};l.onclick=()=>go(-1);r.onclick=()=>go(1);e.onchange=()=>{sh();on(e.value)};b.append(l,v,e,r);b.sel=e;b.show=sh;sh();return b}
 static slide([a,b,c,f],on){const w=mkel('div','sld'),e=mkel('input'),v=mkel('output');e.type='range';[e.min,e.max,e.step]=[a,b,c];const sh=()=>{v.textContent=f(+e.value);e.style.setProperty('--p',(e.value-a)/(b-a)*100+'%')};e.oninput=()=>{sh();on(+e.value)};w.append(e,v);w.inp=e;w.show=sh;return w}
 static line(t,c,help){const l=mkel('div','qo'),n=mkel('span','qn',t);l.append(n,c);if(help!==undefined)l.append(mkel('small','',help));return l}
 page(t){let p=this.pg[t];if(!p){p=this.pg[t]=mkel('section','sec');p.dataset.p=t;$('opts').append(p)}return p}
 tab(t){this.cur_=t;document.querySelectorAll('#pages [data-p]').forEach(p=>{if(p.tagName=='SECTION')p.hidden=p.dataset.p!=t});document.querySelectorAll('.tabs [data-t]').forEach(b=>b.setAttribute('aria-selected',b.dataset.t==t));$('pages').scrollTop=0}
 build(){this.pg={};$('opts').textContent='';const b=this.page('gfx');const top=mkel('div','qstat');this.cur=mkel('span');this.st=mkel('span');top.append(this.cur,this.st);b.append(top);this.rows=[this.row(b)];const bt=this.bt=mkel('button','qbench','自動找出最適合這台電腦的畫質');bt.type='button';bt.onclick=()=>this.bench();b.append(bt);
  if($('q0')){$('q0').textContent='';const q=this.q0=Settings.step([...ORD.map(p=>[p,'畫質　'+NAME[p]]),['custom','畫質　'+NAME.custom]],v=>this.put('preset',v));q.sel.setAttribute('aria-label','畫質');$('q0').append(q)}
  let g=b;for(const[t,k,ty,a,cost,help]of UI){if(t=='#'){g=this.page(a||'gfx');g.append(mkel('h3','',k));continue}
   let c,e;if(ty=='sel'){c=Settings.step(a,v=>this.put(k,NUM.has(k)?+v:v));e=c.sel;e._s=c.show}else if(ty=='chk'){c=e=mkel('input','sw');e.type='checkbox';e.onchange=()=>this.put(k,e.checked?1:0)}else{c=Settings.slide(a,v=>{clearTimeout(this.tt);this.tt=setTimeout(()=>this.put(k,v),LIVE.has(k)?0:120)});e=c.inp;e._s=c.show}
   e.id='s_'+k;e.setAttribute('aria-label',t);const l=Settings.line(t,c,help||'');if(cost){const m=mkel('span','c');m.title=['','對 FPS 影響小','對 FPS 影響中','對 FPS 影響大'][cost];for(let i=0;i<3;i++)m.append(mkel('u',i<cost?'on':''));l.firstChild.append(m)}const h=l.lastChild;h._t=help||'';g.append(l);this.el[k]=[e,ty,h,l]}
  g=b;g.append(mkel('h3','','我的設定檔'));this.sl=[0,1,2].map(i=>{const r=mkel('div','qslot'),n=mkel('span'),L=mkel('button','','套用'),V=mkel('button','','儲存');L.type=V.type='button';L.onclick=()=>{this.load(this.slots[i]);this.apply();this.save()};V.onclick=()=>{this.slots[i]={...S};try{localStorage.setItem('jpst-gfx-slots',JSON.stringify(this.slots))}catch(e){}this.sync()};r.append(n,L,V);g.append(r);return[n,L]});
  const R=mkel('button','qbench','恢復建議值');R.type='button';R.onclick=()=>{Object.assign(S,FREE);this.put('preset',this.rec)};g.append(R);
  // the world itself
  const w=this.w,W_=this.page('game'),f=W_.firstChild,put=(...x)=>x.forEach(q=>W_.insertBefore(q,f));const tm=v=>`${String(Math.floor(v)).padStart(2,'0')}:${String(Math.floor(v%1*60)).padStart(2,'0')}`;
  this.time=Settings.slide([0,23.95,.05,tm],v=>{w.env.time=v;w.env.dirty=9});this.time.inp.id='time';const rt=Settings.step([['0','停住'],['0.0002778','真實時間'],['0.0133333','一天 30 分鐘'],['0.06','一天 7 分鐘']],v=>w.env.rate=+v);rt.sel.value='0.0133333';rt.show();
  const wx=this.wx=Settings.step([['clear','晴'],['cloudy','陰'],['rain','雨'],['storm','雷雨']],v=>{w.env.weather=v;w.events.auto=0});const ch=this.ch=Settings.step([[0,'淺藍襯衫男性'],[1,'粉色襯衫女性'],[2,'西裝外套女性'],[5,'深色外套男性'],[9,'上班族男性'],[11,'上班族女性'],[13,'外套男性']],v=>w.setChar(+v));
  put(mkel('h3','','世界'),Settings.line('角色',ch),Settings.line('時間',this.time),Settings.line('時間流速',rt),Settings.line('天氣',wx));
  W_.append(mkel('h3','','存檔'));const wp=mkel('button','btn d','刪除進度，重新開始');wp.type='button';let ask=0;wp.onclick=()=>{if(!ask){ask=1;wp.textContent='再按一次就會刪除金錢、車輛和任務進度';setTimeout(()=>{ask=0;wp.textContent='刪除進度，重新開始'},4000);return}try{localStorage.removeItem('jpst-save')}catch(e){}w.game&&(w.game.save=()=>{});location.reload()};W_.append(wp);
  document.querySelectorAll('.tabs [data-t]').forEach(b=>b.onclick=()=>this.tab(b.dataset.t));this.tab('game')}
 open(){const w=this.w;$('mY').textContent='¥'+Math.round(w.yen).toLocaleString();$('mT').textContent=$('wx').textContent+'　'+$('clock').textContent;this.time.inp.value=w.env.time;this.time.show();this.wx.sel.value=w.env.weather;this.wx.show()}
 stat(){if($('menu').hidden||!this.w.ready)return;const p=this.w.env.post;this.st.textContent=`${this.w.fpsNow||0} FPS　${p.w}×${p.h} → ${p.W}×${p.H}`}
 sync(){for(const k in this.el){const[e,t,h,l]=this.el[k];if(t=='chk')e.checked=!!S[k];else{e.value=k=='fsrm'?String([.77,.67,.59,.5,1].find(q=>Math.abs(q-S.upq)<.006)??''):String(S[k]);e._s&&e._s()}const w=LOCK[k]&&LOCK[k]();e.disabled=!!w;l.classList.toggle('lk',!!w);h.textContent=w||h._t}
  for(const r of this.rows)for(const b of r.children){b.setAttribute('aria-pressed',b.dataset.p==S.preset);b.title=b.dataset.p==this.rec?'建議':''}
  this.cur.textContent=`${NAME[S.preset]}${S.preset==this.rec?'（建議）':''}`;if(this.q0){this.q0.sel.value=S.preset;this.q0.show()}
  this.sl.forEach(([n,L],i)=>{const x=this.slots[i];n.textContent=`設定檔 ${i+1}　${x?NAME[x.preset]||'自訂':'空的'}`;L.disabled=!x})}
 put(k,v){if(k=='fsrm'){k='upq'}if(k=='preset'){if(v!='custom')Object.assign(S,PRE[v]);S.preset=v}else{S[k]=v;if(k in PRE.high)S.preset='custom'}this.apply();this.save()}
 cycle(d){const i=ORD.indexOf(S.preset),n=i<0?ORD.indexOf(this.rec):Math.max(0,Math.min(ORD.length-1,i+d));this.put('preset',ORD[n]);return NAME[ORD[n]]}
 // walk down from the top preset and stop at the first one that stays smooth
 async bench(){if(this.bn)return;this.bn=1;const L=t=>this.bt.textContent=t,T=()=>new Promise(r=>requestAnimationFrame(r));let pick='potato',f=0;for(const p of[...ORD].reverse()){Object.assign(S,PRE[p]);S.preset=p;this.apply();L(`測試中：${NAME[p]}…`);const w0=performance.now();while(performance.now()-w0<1300)await T();let n=0;const t0=performance.now();while(performance.now()-t0<1500){await T();n++}f=n*1000/(performance.now()-t0);if(f>=54||p=='potato'){pick=p;break}}this.put('preset',pick);L(`結果：${NAME[pick]}，約 ${Math.round(f)} FPS（再測一次）`);this.bn=0}
 save(){this.saved=true;try{localStorage.setItem('jpst-gfx',JSON.stringify({...S,v:3}))}catch(e){}}
 preset(p){Object.assign(S,PRE[p]);S.preset=p;this.apply()}
 apply(){const w=this.w,env=w.env,o=this.last||{},ch=(...k)=>k.some(x=>o[x]!==S[x]);
  if(ch('shade','lights')||(o.shadow=='off')!=(S.shadow=='off')){Q.shade=S.shade;const up=m=>{for(const x of Array.isArray(m)?m:[m])if(x&&!x.isShaderMaterial){x.dispose();x.needsUpdate=true}};w.scene.traverse(q=>{if(q.material)up(q.material)});for(const k in M)if(M[k]&&M[k].isMaterial)M[k].needsUpdate=true;if(ch('shade'))env.bkGo=1}
  if(ch('tex','aniso')){texQuality(S.tex,Math.min(S.aniso,w.r.capabilities.getMaxAnisotropy()));const n=Math.min(1024,S.tex);if(buildArrays.S&&buildArrays.S!=n)buildArrays(n)}
  if(ch('shade','shadow','shq','shd','shev','lights','refl','ao','ssr','rtc','bloom','up','upq','aa','res','dpr','rainq','dyn','dynmin')){env.dyn_=1;env.set(S)}env.S=S;{const p=env.post;p.sharp=S.sharp;p.aoK=S.aoK;p.blK=S.blK}
  if(ch('dist','lod','prop','cars','peds','carf')){w.city.qk=S.lod;w.city.dk=S.dist;w.propK=S.prop;w.tr.max=S.cars;w.tr.near_=26*S.lod;w.tr.full_=S.carf;w.tr.far_=150*S.dist;w.crowd(S.peds);const far=w.tr.cars.filter(c=>c.ai&&!c.keep).sort((a,b)=>Math.hypot(b.x-w.pl.x,b.z-w.pl.z)-Math.hypot(a.x-w.pl.x,a.z-w.pl.z));far.slice(0,Math.max(0,far.length-S.cars)).forEach(c=>c.dead=1);if(w.ready&&!w.ug)w.city.update(0,true)}
  w.fov=S.fov;w.sens=S.sens*(1);w.inv=S.inv;w.shakeK=S.shake;w.au.setVol(S.vol,S.vEng,S.vAmb,S.vSfx);w.tips=S.tips;w.sensA=S.sensA;if(w.game&&w.game.cb){w.game.cb.diff=S.diff;w.game.cb.assist=S.assist<0?(matchMedia('(pointer:coarse)').matches?1:0):+S.assist};w.navS={north:S.north,turn:S.nturn,road:S.nroad,beep:S.nbeep};$('fps').hidden=!S.fps;w.blobOff=!S.blob;for(const m of w.dress||[])m.visible=S.shade!='lite';this.last={...S};this.sync()}
}
