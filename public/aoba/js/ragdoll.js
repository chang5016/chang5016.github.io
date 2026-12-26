// Bodies that fall by themselves: thirteen points on sticks (Verlet), laid back on to the skeleton every frame
import * as THREE from 'three';
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
// points: hips, shoulders, head, elbows, hands, knees, feet
const PT=['L_Thigh','R_Thigh','L_UpperArm','R_UpperArm','Head','L_Forearm','R_Forearm','L_Hand','R_Hand','L_Calf','R_Calf','L_Foot','R_Foot'],RD=[.10,.10,.11,.11,.10,.05,.05,.04,.04,.06,.06,.05,.05],MS=[3,3,3,3,1.6,.8,.8,.6,.6,1.4,1.4,1,1];
const ST=[[0,1],[2,3],[0,2],[1,3],[0,3],[1,2],[4,2],[4,3],[2,5],[5,7],[3,6],[6,8],[0,9],[9,11],[1,10],[10,12]];
// never closer than: head to hips, hand to shoulder, foot to hip, knee to knee, foot to foot, elbow to far shoulder
const MN=[[4,0,.50],[4,1,.50],[7,2,.20],[8,3,.20],[11,0,.42],[12,1,.42],[9,10,.13],[11,12,.12],[5,3,.24],[6,2,.24],[5,0,.18],[6,1,.18],[9,2,.34],[10,3,.34]];
const m1=new THREE.Matrix4(),a=V(),b=V(),c=V(),e=V();
export class Rag{
 constructor(w,p,vx,vy,vz,o={}){this.w=w;this.p=p;p.g.updateMatrixWorld(true);this.P=PT.map(n=>p.b[n].getWorldPosition(V()));this.t=0;this.q=0;this.acc=0;this.L=ST.map(([i,j])=>this.P[i].distanceTo(this.P[j]));this.G0=p.g.matrixWorld.clone();this.F0=this.frame(m1.clone()).invert();this.r=RD;this.yy=o.yy;
  // where the push lands: high hits throw the shoulders, low ones sweep the legs
  const hy=o.hy??1.2,y0=p.g.position.y,sx=(Math.random()-.5)*.7,D=1/60;this.O=this.P.map((q,i)=>{const h=q.y-y0,k=Math.max(.25,1.15-Math.abs(h-hy)*1.05)*(1+(Math.random()-.5)*.25),tw=(i%2?1:-1)*sx;return q.clone().sub(V((vx*k-vz*tw*.35)+(o.bx||0),vy*k,(vz*k+vx*tw*.35)+(o.bz||0)).multiplyScalar(D))});this.fl=null}
 frame(m){const P=this.P;a.copy(P[2]).add(P[3]).sub(P[0]).sub(P[1]).normalize();b.copy(P[0]).sub(P[1]).add(P[2]).sub(P[3]);b.addScaledVector(a,-b.dot(a)).normalize();c.crossVectors(b,a);e.copy(P[0]).add(P[1]).multiplyScalar(.5);return m.makeBasis(b,a,c).setPosition(e)}
 floor(x,z){return this.yy??this.w.ground(x,z)}
 sub(){const P=this.P,O=this.O,w=this.w,D=1/60;for(let i=0;i<13;i++){const p=P[i],o=O[i],vx=(p.x-o.x)*.992,vy=(p.y-o.y)*.996,vz=(p.z-o.z)*.992;o.copy(p);p.x+=vx;p.y+=vy-9.8*D*D;p.z+=vz}
  for(let k=0;k<7;k++){for(let s=0;s<ST.length;s++){const[i,j]=ST[s],p=P[i],q=P[j],dx=q.x-p.x,dy=q.y-p.y,dz=q.z-p.z,l=Math.sqrt(dx*dx+dy*dy+dz*dz)||1e-6,f=(l-this.L[s])/l,wi=MS[j]/(MS[i]+MS[j]),wj=1-wi;p.x+=dx*f*wi;p.y+=dy*f*wi;p.z+=dz*f*wi;q.x-=dx*f*wj;q.y-=dy*f*wj;q.z-=dz*f*wj}
   for(const[i,j,m]of MN){const p=P[i],q=P[j],dx=q.x-p.x,dy=q.y-p.y,dz=q.z-p.z,l=Math.sqrt(dx*dx+dy*dy+dz*dz)||1e-6;if(l>=m)continue;const f=(l-m)/l*.5;p.x+=dx*f;p.y+=dy*f;p.z+=dz*f;q.x-=dx*f;q.y-=dy*f;q.z-=dz*f}
   // knees bend forwards, elbows backwards
   if(k%3==1){a.copy(P[2]).add(P[3]).sub(P[0]).sub(P[1]).normalize();b.copy(P[0]).sub(P[1]).normalize();c.crossVectors(b,a);for(const[h,n,f,s]of[[0,9,11,1],[1,10,12,1],[2,5,7,-1],[3,6,8,-1]]){const p=P[h],q=P[n],r=P[f],u=((q.x-(p.x+r.x)/2)*c.x+(q.y-(p.y+r.y)/2)*c.y+(q.z-(p.z+r.z)/2)*c.z)*s;if(u<.0){const g=(.01-u)*s*.5;q.x+=c.x*g;q.y+=c.y*g;q.z+=c.z*g;r.x-=c.x*g*.4;r.y-=c.y*g*.4;r.z-=c.z*g*.4}}}
   if(k>3)for(let i=0;i<13;i++){const p=P[i],o=O[i],y=this.fl[i]+RD[i];if(p.y<y){const im=o.y-p.y;p.y=y;o.x+=(p.x-o.x)*.42;o.z+=(p.z-o.z)*.42;o.y=y+im*.12;if(!this.hit&&i<5&&im>.028){this.hit=1;w.au.any('fall',4,{g:.7,x:p.x,z:p.z})}}}}}
 step(dt){if(this.sleep)return;this.t+=dt;this.acc=Math.min(.1,this.acc+dt);const P=this.P,w=this.w;let n=0;
  while(this.acc>=1/60){this.acc-=1/60;if(!this.fl||--this.fk<=0){this.fk=3;this.fl=P.map(p=>this.floor(p.x,p.z));const me={yy:this.yy};for(const i of[0,1,2,3,4,7,8,11,12]){const q=w.pc(me,P[i].x,P[i].z,RD[i]);const dx=q[0]-P[i].x,dz=q[1]-P[i].z,d=dx*dx+dz*dz;if(d>1e-8&&d<.25){P[i].x=q[0];P[i].z=q[1];this.O[i].x+=dx*.8;this.O[i].z+=dz*.8}}}this.sub();n++}
  let v=0;for(let i=0;i<13;i++)v=Math.max(v,P[i].distanceToSquared(this.O[i]));this.q=v<4e-6?this.q+dt:0;if((this.q>.5||this.t>7)&&this.t>1)this.sleep=1;this.pose()}
 pose(){const p=this.p,g=p.g,P=this.P,B=p.b;const M=this.frame(new THREE.Matrix4()).multiply(this.F0).multiply(this.G0),s=V();M.decompose(g.position,g.quaternion,s);g.updateMatrixWorld(true);
  for(const[u,m,i,l,j]of[['L_UpperArm','L_Forearm',5,'L_Hand',7],['R_UpperArm','R_Forearm',6,'R_Hand',8],['L_Thigh','L_Calf',9,'L_Foot',11],['R_Thigh','R_Calf',10,'R_Foot',12]]){p.aim(B[u],B[m],P[i]);p.aim(B[m],B[l],P[j])}if(B.Neck)p.aim(B.Neck,B.Head,P[4]);p.x=(P[0].x+P[1].x)/2;p.z=(P[0].z+P[1].z)/2}
 shove(x,y,z,k=1){this.sleep=0;this.q=0;for(const o of this.O){o.x-=x/60*k;o.y-=y/60*k;o.z-=z/60*k}}
 // back to a clip: which way the body lies, and the pose to blend out of
 end(){const P=this.P,p=this.p,hx=P[2].x+P[3].x-P[0].x-P[1].x,hz=P[2].z+P[3].z-P[0].z-P[1].z;p.rot=Math.atan2(-hx,-hz);p.g.rotation.set(0,p.rot,0);p.rag=null;const L=[];p.m.traverse(o=>{if(o.isBone||o.name.startsWith('Bip01'))L.push([o,o.quaternion.clone(),o.position.clone()])});p.bl_={L,t:0};return p}
}
// after a clip has posed the skeleton: ease out of the saved pose
export function ease(p,dt,T=.45){const B=p.bl_;if(!B)return;B.t+=dt;const k=1-Math.min(1,B.t/T);if(k<=0){p.bl_=null;return}const s=k*k*(3-2*k);for(const[o,q,v]of B.L){o.quaternion.slerp(q,s);o.position.lerp(v,s)}}
