// Random street incidents
import * as THREE from 'three';
import {G,M} from './mats.js';
const R=(a,b)=>a+Math.random()*(b-a),pick=a=>a[Math.random()*a.length|0];
export class Events{
 constructor(w){this.w=w;this.next=16;this.auto=1;this.wxT=R(70,130);this.last='';this.chimed=-1;this.q=0;this.initBirds();this.initLeaves();this.pf=[];const g=new THREE.RingGeometry(.02,.035,14).rotateX(-Math.PI/2);for(let i=0;i<8;i++){const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:0xcfd8e0,transparent:true,opacity:0,depthWrite:false}));m.userData.noAO=1;m.visible=false;w.scene.add(m);this.pf.push({m,t:9})}
  this.wm=new THREE.Group();const a=new THREE.Mesh(new THREE.BoxGeometry(.115,.022,.09),new THREE.MeshStandardMaterial({color:0x4a2412,roughness:.55})),b=new THREE.Mesh(new THREE.BoxGeometry(.105,.008,.03),new THREE.MeshStandardMaterial({color:0xb49a56,metalness:.6,roughness:.35}));a.castShadow=true;b.position.set(0,.014,.02);this.wm.add(a,b)}
 puff(p){const f=this.pf.shift();f.t=0;f.m.position.set(p.x,p.y+.012,p.z);f.m.visible=true;this.pf.push(f)}
 initBirds(){this.birds=[];const P=[[-51,11.62,-6.1],[-50.2,11.6,-6.1],[-23,11.33,-6.1],[-22.3,11.34,-6.9],[9.5,11.36,-5.3],[10.2,11.35,-6.1],[41,11.3,-6.9],[-3.75,11.5,-23],[-3.0,11.5,-24]];for(const p of P){const g=this.w.crowT.clone(true);g.position.set(...p);g.rotation.y=R(0,6.28);const b={g,h:new THREE.Vector3(...p),w:[g.getObjectByName('crow_wL'),g.getObjectByName('crow_wR')],st:0,t:R(0,9)};this.fold(b);this.w.scene.add(g);this.birds.push(b)}this.crowT=20}
 fold(b){b.w[0].rotation.x=1.35;b.w[1].rotation.x=-1.35;b.w[0].scale.setScalar(.62);b.w[1].scale.setScalar(.62)}
 scare(){for(const b of this.birds)if(!b.st){b.st=1;b.t=-R(0,.5);b.a=R(0,6.28);b.w.forEach(w=>w.scale.setScalar(1))}const b=this.birds[0].g.position;this.w.au.crow(b.x,b.z)}
 initLeaves(){const n=90;this.lv=new THREE.InstancedMesh(new THREE.PlaneGeometry(.055,.035),new THREE.MeshStandardMaterial({color:0x8a8a45,side:THREE.DoubleSide,roughness:.8}),n);this.lv.frustumCulled=false;this.lv.userData.noAO=1;this.lv.visible=false;this.lp=Array.from({length:n},()=>({p:new THREE.Vector3(R(-14,14),R(0,4),R(-14,14)),v:R(.7,1.4),s:R(0,9)}));this.w.scene.add(this.lv)}
 fire(k){const w=this.w,T=w.toast,tr=w.tr;this.last=k;switch(k){
  case'train':if(tr.train)return;tr.callTrain();T('踏切が鳴っています','平交道警報響起，電車即將通過（南邊）');break;
  case'ambulance':{if(tr.cars.some(c=>c.type=='ambulance'))return;const c=tr.spawnType('ambulance',90,170);if(!c)return;c.siren=1;c.vx_=15;T('救急車が通ります','救護車接近，車輛會靠邊讓道');break}
  case'quake':this.q=9;G.uQuake.value=.001;w.au.alert();T('地震です！','偵測到搖晃，請遠離圍牆和電線桿（模擬）',7000);w.peds.panic=9;setTimeout(()=>this.scare(),900);break;
  case'blackout':if(w.env.power<1)return;w.env.power=0;w.env.dirty=9;this.pw=14;w.au.noise(.25,{f:90,type:'lowpass',g:1});T('停電発生','附近停電，號誌和店家的燈都熄了');break;
  case'crows':this.scare();T('カラスが飛び立った','烏鴉從電線上飛起');break;
  case'wind':w.env.gust=1;this.gt=9;this.scareIf();T('突風','一陣強風吹過，落葉四散');break;
  case'bike':{const d=Math.random()<.5?1:-1,s=w.pl.z>0?1:-1;if(Math.abs(w.pl.z)>14||Math.abs(w.pl.x)>150)return;const x=w.pl.x-d*34;const z=s>0?4.95:-4.6;const n=pick([['Female_Adult_02',1],['Male_Adult_05',0],['Business_Male_03',0],['Female_Adult_09',1]]);w.peds.cyclist(n[0],n[1],[x,z,d]);if(!this.bk){this.bk=1;T('自転車が来ます','有人騎腳踏車經過，擋到路會按鈴')}break}
  case'jay':{const c=w.peds.list.filter(p=>p.st=='walk'&&!p.inside&&!p.et&&!p.down&&!p.idle&&!p.flee&&Math.hypot(p.x-w.pl.x,p.z-w.pl.z)<45).sort((a,b)=>Math.hypot(a.x-w.pl.x,a.z-w.pl.z)-Math.hypot(b.x-w.pl.x,b.z-w.pl.z))[0];if(!c)return;const n=tr.nearNode(c.x,-c.z);const ew=Math.abs(c.z+n.y)<7,rx=ew?c.x:n.x-(c.x-n.x),rz=ew?-n.y-(c.z+n.y):c.z;if(!ew&&Math.abs(c.x-n.x)>7)return;let b=null,bd=1e9;for(const k in w.NODES){const q=w.NODES[k],d=Math.hypot(q.x-rx,q.z-rz);if((ew?Math.abs(q.z-rz):Math.abs(q.x-rx))<1.2&&d<bd&&!/^k/.test(k)){bd=d;b=q}}if(!b)return;c.jay=1;c.jT=11;c.from={x:c.x,z:c.z,k:'_',e:[]};c.to=b;c.et='';c.sp=2.1;c.wait=0;T('飛び出し注意','有人直接穿越馬路，車輛緊急煞車');break}
  case'wallet':{if(this.item)return;const s=Math.sign(w.pl.z||1),x=Math.max(-80,Math.min(80,w.pl.x+pick([-1,1])*R(4,8)));const z=w.pl.z+R(-2,2);const[a,b]=w.collide(x,z,.4);this.item=this.wm;this.item.position.set(a,w.ground(a,b)+.013,b);this.item.rotation.y=R(0,6);w.scene.add(this.item);T('財布が落ちている','附近有人掉了錢包，找找看，可以交給便利商店');break}
  case'chime':w.au.chime(-20,-30);T('夕方の時報','鎮上廣播播放童謠《夕燒小燒》，提醒孩子回家');break;
  
  case'thunder':w.env.weather='storm';this.w.au;T('ゲリラ豪雨','午後雷陣雨來襲',4200);this.th=6;break}}
 scareIf(){if(Math.random()<.6)this.scare()}
 pay(n){const w=this.w;if(w.yen<n){w.toast('残高が足りません','錢不夠了');return false}w.yen-=n;w.hud();return true}
 buyDrink(){if(!this.pay(130))return;this.w.au.coin();const d=pick([['冷たい麦茶','冰麥茶'],['缶コーヒー 微糖','微糖罐裝咖啡'],['レモンソーダ','檸檬汽水'],['スポーツドリンク','運動飲料'],['コーンポタージュ','玉米濃湯']]);const lucky=Math.random()<.08;setTimeout(()=>{this.w.toast(d[0],'買到了'+d[1]);if(lucky){this.w.yen+=130;this.w.hud();this.w.toast('当たり！もう一本','中獎了，再送一罐')}},900)}
 buyFood(){if(!this.pay(150))return;const w=this.w;w.au.tone(1850,.1,{g:.1});w.toast('ありがとうございました',pick(['買了鮭魚飯糰','買了鮪魚美乃滋飯糰','買了明太子飯糰']))}
 pray(){this.w.au.shrine();const f=pick([['大吉','願望成真，出門會遇到好事'],['中吉','慢慢來，事情會順利'],['小吉','小小的好運就在身邊'],['吉','保持平常心'],['末吉','晚一點會轉好'],['凶','今天過馬路要特別小心']]);setTimeout(()=>this.w.toast('おみくじ：'+f[0],f[1],6500),2300)}
 pickup(){this.w.scene.remove(this.item);this.item=null;this.wallet=1;this.w.toast('財布を拾った','撿到錢包，拿去便利商店交給店員吧')}
 giveWallet(){this.wallet=0;this.w.yen+=500;this.w.hud();this.w.toast('お預かりします','店員收下了錢包，失主後來送上 ¥500 謝禮',6000)}
 update(dt,now){const w=this.w,env=w.env;
  // below ground you neither see nor hear the street, only the big shakes
  const under=w.pl.y<-1.2;if(under){this.next=Math.max(this.next,3);this.wxT=Math.max(this.wxT||0,2)}
  this.next-=dt;if(this.next<0){this.next=R(22,48);const h=env.time,L=['train','train','bike','bike','bike','ambulance','crows','wind','jay','jay','wallet'];if(Math.random()<.10)L.push('quake','quake');if(env.night>.6)L.push('blackout');if(env.time>13&&env.time<18&&env.weather!='storm')L.push('thunder');const c=L.filter(k=>k!=this.last);this.fire(pick(c))}
  if(this.auto){this.wxT-=dt;if(this.wxT<0){this.wxT=R(90,190);env.weather=pick({clear:['cloudy','cloudy','rain'],cloudy:['clear','clear','rain'],rain:['cloudy','clear','storm'],storm:['rain','cloudy']}[env.weather]);if(env.weather=='rain')w.toast('雨が降ってきた','開始下雨了，按 U 可以撐傘')}}
  const d=Math.floor(env.time);if(d==17&&this.chimed!=17&&!under){this.fire('chime')}this.chimed=d;
  if(this.q>0){this.q-=dt;const e=9-this.q;G.uQuake.value=Math.min(1,e/1.8)*Math.min(1,this.q/3.5);if(this.q<=0){G.uQuake.value=0;w.toast('揺れが収まりました','搖晃停止了')}}
  if(this.pw>0){this.pw-=dt;if(this.pw<1.2&&this.pw>.2)env.power=Math.random()<.25?1:0;if(this.pw<=0){env.power=1;env.dirty=9;w.toast('復旧しました','電力恢復了')}}
  if(this.gt>0){this.gt-=dt;env.gust=Math.max(env.gust,Math.min(1,this.gt/3))}
  if(env.weather=='storm'&&env.rain>.7){this.th=(this.th??8)-dt;if(this.th<0){this.th=R(7,20);env.flash=1.4;const l=R(.4,2.6);setTimeout(()=>w.au.thunder(1.2-l*.3),l*1000)}}
  for(const p of w.peds.list)if(p.jay){p.jT-=dt;if(p.jT<0){p.jay=0;p.sp=1.3}}
  for(const f of this.pf)if(f.t<.5){f.t+=dt;f.m.scale.setScalar(1+f.t*9);f.m.material.opacity=Math.max(0,.4-f.t*.8);if(f.t>=.5)f.m.visible=false}
  // birds
  this.crowT-=dt;if(this.crowT<0){this.crowT=R(18,45);if(env.night<.5&&env.rain<.3){const b=pick(this.birds).g.position;w.au.crow(b.x,b.z)}}
  for(const b of this.birds){b.t+=dt;const p=b.g.position;if(b.st==0){if(Math.sin(b.t*1.3)>.995)b.g.rotation.y+=R(-.5,.5);p.y=b.h.y+.02*Math.sin(now*1.3+b.h.x)*G.uWind.value}else if(b.t>0){const T=b.t,rad=Math.min(26,T*4),a=b.a+T*.33;const tx=b.h.x+Math.cos(a)*rad,tz=b.h.z+Math.sin(a)*rad,ty=b.h.y+Math.min(9,T*2.2)+Math.sin(T*.8);let gx=tx,gy=ty,gz=tz;if(T>16){const k=Math.min(1,(T-16)/6);gx=tx+(b.h.x-tx)*k;gy=ty+(b.h.y-ty)*k;gz=tz+(b.h.z-tz)*k;if(k>=1){b.st=0;p.copy(b.h);b.g.rotation.set(0,R(0,6.28),0);this.fold(b);continue}}const dx=gx-p.x,dz=gz-p.z;p.set(gx,gy,gz);if(dx*dx+dz*dz>1e-6)b.g.rotation.y=Math.atan2(-dz,dx);const fl=Math.sin(T*(T<4?19:12)+b.h.x)*(Math.sin(T*.9)>.3&&T>5?.12:.85);b.w[0].rotation.x=-fl;b.w[1].rotation.x=fl}}
  // leaves
  const wd=G.uWind.value;this.lv.visible=wd>1.1&&!w.indoor;if(this.lv.visible){const m=this._m||(this._m=new THREE.Matrix4()),q=this._q||(this._q=new THREE.Quaternion()),e=new THREE.Euler(),s=new THREE.Vector3(1,1,1);this.lp.forEach((l,i)=>{l.p.x+=dt*wd*3.4*l.v;l.p.y+=dt*(Math.sin(now*2.3+l.s)*1.1-.12);l.p.z+=dt*Math.cos(now*1.7+l.s)*1.4;const c=w.pl;if(l.p.x>c.x+14)l.p.x-=28;if(l.p.x<c.x-14)l.p.x+=28;if(l.p.z>c.z+14)l.p.z-=28;if(l.p.z<c.z-14)l.p.z+=28;l.p.y=Math.max(.04,Math.min(5,l.p.y));e.set(now*5*l.v+l.s,now*3+l.s,now*4.2);q.setFromEuler(e);m.compose(l.p,q,s);this.lv.setMatrixAt(i,m)});this.lv.instanceMatrix.needsUpdate=true}
 }
}
