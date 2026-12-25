// lettering, screens and clocks of the railway buildings: drawn on canvases, our own names and marks
import * as THREE from 'three';
const SER='"Hiragino Mincho ProN","Noto Serif JP","Yu Mincho",serif',SAN='"Noto Sans JP","Hiragino Sans","Noto Sans TC",sans-serif';
export class Signs{
 constructor(M){this.M=M;const w=this.w=M.w,sc=w.scene;this.L=[];
  const cv=(W,H,f,o={})=>{const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');f(x,W,H);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t};
  const mat=(t,o={})=>new THREE.MeshStandardMaterial({map:t,emissiveMap:t,emissive:0xffffff,emissiveIntensity:o.e??.3,transparent:!!o.a,alphaTest:o.a?.04:0,depthWrite:!o.a,roughness:.55});
  const put=(m,W,H,x,y,z,ry)=>{const g=new THREE.Mesh(new THREE.PlaneGeometry(W,H),m);g.position.set(x,y,z);g.rotation.y=ry;g.userData.noAO=1;sc.add(g);this.L.push(g);return g};
  const txt=(s,c,f,sz,ls=.1,wt=600)=>(x,W,H)=>{x.clearRect(0,0,W,H);x.fillStyle=c;x.textAlign='center';x.textBaseline='middle';x.font=`${wt} ${sz*H}px ${f}`;try{x.letterSpacing=ls*sz*H+'px'}catch(e){}x.fillText(s,W/2+ls*sz*H/2,H*.54,W*.98)};
  const leaf=(x,cx,cy,r,c)=>{x.fillStyle=c;for(const s of[-1,1]){x.beginPath();x.moveTo(cx,cy+r);x.bezierCurveTo(cx+s*r*1.25,cy+r*.6,cx+s*r*1.1,cy-r*.8,cx+s*r*.25,cy-r);x.bezierCurveTo(cx+s*r*.05,cy-r*.2,cx+s*r*.02,cy+r*.4,cx,cy+r);x.fill()}};
  // front of the central station: name in the frieze, name plates over the arches, banners
  const X=1140;put(mat(cv(2048,64,txt('AOBA CENTRAL STATION　·　青葉中央駅　·　MMXXVI',"#5b5344",SER,.74,.22)),{a:1,e:0}),62,1.55*.95,X,17.72,13.0,Math.PI);
  const np=mat(cv(1024,152,(x,W,H)=>{x.fillStyle='#d9cfb8';x.fillRect(0,0,W,H);txt('青葉中央駅','#2c2a24',SER,.66,.16,700)(x,W,H);x.globalCompositeOperation='destination-over';x.fillStyle='#d9cfb8';x.fillRect(0,0,W,H);x.globalCompositeOperation='source-over'}),{e:.12});
  const bn=mat(cv(256,1024,(x,W,H)=>{x.fillStyle='#0d2c66';x.fillRect(0,0,W,H);x.fillStyle='#2e74bd';x.fillRect(0,0,W,280);leaf(x,W/2,140,72,'#fff');x.fillStyle='#fff';x.textAlign='center';x.textBaseline='middle';x.font=`700 118px ${SER}`;[...'青葉中央駅'].forEach((s,i)=>x.fillText(s,W/2,372+i*128))}),{e:.25});
  const zp=12.;for(const cx of[1187.5,1092.5]){put(np,5.3,.78,cx,12.85,zp-.01,Math.PI);for(const s of[-1,1])put(bn,1.0,8.5,cx+s*5.2,8.9,zp-.45,Math.PI)}
  // the hall: five blue screens on each end wall, lettering on the cornice
  const s1=mat(cv(1024,410,(x,W,H)=>{x.fillStyle='#0f3f94';x.fillRect(0,0,W,H);txt('青葉中央駅','#fff',SER,.36,.1,600)(Object.assign(x,{}),W,H*.8);x.globalCompositeOperation='destination-over';x.fillStyle='#0f3f94';x.fillRect(0,0,W,H);x.globalCompositeOperation='source-over';x.fillStyle='#cfe2ff';x.font=`500 40px ${SER}`;x.textAlign='center';try{x.letterSpacing='14px'}catch(e){}x.fillText('AOBA CENTRAL',W/2,H*.76)}),{e:1.05}),s2=mat(cv(1024,410,(x,W,H)=>{const g=x.createLinearGradient(0,0,0,H);g.addColorStop(0,'#0d3a8c');g.addColorStop(1,'#1c62c4');x.fillStyle=g;x.fillRect(0,0,W,H);leaf(x,W/2,H/2,130,'#fff')}),{e:1.05});
  for(const[x,ry]of[[1140-33.93,Math.PI/2],[1140+33.93,-Math.PI/2]])for(let i=0;i<5;i++)put(i%2?s1:s2,7.3,2.95,x,6.62,24+4.2+i*8.4,ry);
  const co=t=>mat(cv(2048,72,txt(t,'#e9e6da',SER,.66,.3)),{a:1,e:.35});const c1=co('A O B A　C E N T R A L　S T A T I O N　青葉中央駅'),c2=co('西 へ 東 へ　海 へ 山 へ　EVERY LINE LEADS HOME');put(c1,34,.8,1140,9.80,24.38,0);put(c2,34,.8,1140,9.80,65.62,Math.PI);
  // coloured light washing the court walls after dark, warm light under the colonnade
  this.gm=[];const wash=(c0,W,H,n,x,y,z,ry)=>{const t=cv(1024,128,(q,w,h)=>{q.fillStyle='#000';q.fillRect(0,0,w,h);q.globalCompositeOperation='lighter';for(let i=0;i<n;i++){const cx=(i+.5)*w/n,g=q.createRadialGradient(cx,h,2,cx,h,h*1.15);g.addColorStop(0,c0);g.addColorStop(1,'#000');q.fillStyle=g;q.save();q.translate(cx,0);q.scale(Math.max(.4,w/n/h*.62),1);q.translate(-cx,0);q.fillRect(cx-h*2,0,h*4,h);q.restore()}});const m=new THREE.MeshBasicMaterial({map:t,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,fog:false});this.gm.push(m);const o=put(m,W,H,x,y,z,ry);o.renderOrder=4;this.wash=(this.wash||[]);this.wash.push(o);w.env.dyn.push(o)};
  wash('#d86ad0',72,10.5,20,1140,15.4,22.09,0);wash('#d86ad0',72,10.5,20,1140,15.4,67.91,Math.PI);wash('#c86ae0',45.6,10.5,13,1104.1,15.4,45,Math.PI/2);wash('#c86ae0',45.6,10.5,13,1175.9,15.4,45,-Math.PI/2);
  wash('#ffb768',76,13.6,20,1140,9.3,18.93,Math.PI);for(const cx of[1187.5,1092.5])wash('#e9a058',14.6,13,3,cx,9.4,12.1,Math.PI);
  // clock
  this.ck=cv(256,256,()=>{});const cm=mat(this.ck,{e:.95});for(let i=0;i<4;i++){const a=i*Math.PI/2;const g=new THREE.Mesh(new THREE.CircleGeometry(.66,32),cm);g.position.set(1140+Math.sin(a)*1.02,7.25,45+Math.cos(a)*1.02);g.rotation.y=a;g.userData.noAO=1;sc.add(g)}
  for(const[n,z]of[[1,41.6],[2,48.4]])put(mat(cv(512,72,txt(`${n} 番 線　TRACK ${n}`,'#e9bd62',SER,.6,.14,700)),{a:1,e:.6}),2.6,.366,1177.5,2.82,z,-Math.PI/2);
  // glass gate of Aoba Ekimae
  put(mat(cv(1024,96,(x,W,H)=>{txt('青葉駅前駅　AOBA EKIMAE','#1c2f55',SAN,.62,.12,800)(x,W,H)}),{a:1,e:.05}),12.6,1.05,228,4.75,12.32,Math.PI);
  this.t=0}
 update(dt){const nt=this.w.env.night;for(const m of this.gm)m.opacity=nt*.7;for(const o of this.wash)o.visible=nt>.03&&!this.w.ug;this.t-=dt;if(this.t>0)return;this.t=.6;const c=this.w.cam.position,x=this.ck.image.getContext('2d'),T=this.w.env.time,e=this.w.env.night;if(Math.hypot(c.x-1140,c.z-45)<90){x.fillStyle='#f6f1e2';x.fillRect(0,0,256,256);x.save();x.translate(128,128);x.strokeStyle='#15161a';x.lineWidth=8;x.beginPath();x.arc(0,0,122,0,7);x.stroke();for(let i=0;i<12;i++){x.save();x.rotate(i*Math.PI/6);x.fillStyle='#15161a';x.fillRect(-(i%3?3:5),-108,i%3?6:10,i%3?16:26);x.restore()}const h=(a,l,w)=>{x.save();x.rotate(a);x.beginPath();x.moveTo(-w,18);x.lineTo(-w*.6,-l);x.lineTo(w*.6,-l);x.lineTo(w,18);x.fill();x.restore()};h(T%12/12*Math.PI*2,62,8);h(T%1*Math.PI*2,92,5);x.beginPath();x.arc(0,0,10,0,7);x.fill();x.restore();this.ck.needsUpdate=true}}
}
