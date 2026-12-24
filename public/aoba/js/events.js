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
  case'train':if(tr.train)return;tr.callTrain();break;
  case'ambulance':{if(tr.cars.some(c=>c.type=='ambulance'))return;const c=tr.spawnType('ambulance',90,170);if(!c)return;c.siren=1;c.vx_=15;break}
  case'blackout':if(w.env.power<1)return;w.env.power=0;w.env.dirty=9;this.pw=R(16,40);w.au.noise(.25,{f:90,type:'lowpass',g:1});break;
  case'crows':this.scare();break;
  case'wind':w.env.gust=1;this.gt=9;this.scareIf();break;
  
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
  this.next-=dt;if(this.next<0){this.next=R(70,160);const L=['train','train','train','ambulance','crows','wind'];if(env.night>.6&&Math.random()<.35)L.push('blackout');this.fire(pick(L.filter(k=>k!=this.last)))}
  if(this.auto){this.wxT-=dt;if(this.wxT<0){this.wxT=R(90,190);env.weather=pick({clear:['cloudy','cloudy','rain'],cloudy:['clear','clear','rain'],rain:['cloudy','clear','storm'],storm:['rain','cloudy']}[env.weather]);if(env.weather=='rain')w.toast('雨','按 U 撐傘',2600)}}
  
  if(this.q>0){this.q-=dt;const e=9-this.q;G.uQuake.value=Math.min(1,e/1.8)*Math.min(1,this.q/3.5);if(this.q<=0){G.uQuake.value=0;w.toast('揺れが収まりました','搖晃停止了')}}
  if(this.pw>0){this.pw-=dt;if(this.pw<1.2&&this.pw>.2)env.power=Math.random()<.25?1:0;if(this.pw<=0){env.power=1;env.dirty=9;}}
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
