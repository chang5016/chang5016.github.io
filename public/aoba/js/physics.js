// Vehicle dynamics. Cars: 6-DOF rigid body, four sprung wheels, combined-slip tyres, engine + gearbox + differential.
// Motorcycles: single-track model with lean, wheelie and stoppie. World: x east, y up, z south; a = heading (forward = cos a, -sin a)
const cl=(v,a,b)=>v<a?a:v>b?b:v,G=9.81;
// cg = centre of gravity height, wb = wheelbase, bf = share of static load on the front axle, dr = drive share on the front axle
const T=(...p)=>p;
export const DYN={
 kei:{fx:1.24,m:880,cg:.56,wb:2.49,tr:1.28,bf:.61,dr:1,R:0.285,f:1.45,z:3.0,mu:1.12,tq:T([800,48],[2500,62],[4500,70],[6000,63],[7000,45]),red:7000,g:[3.6,2.05,1.35,1.0,.78],fd:5.1,cda:.68,br:5200,st:.62,cyl:3},
 hatch:{fx:1.29,m:1120,cg:.52,wb:2.6,tr:1.51,bf:.61,dr:1,R:0.325,f:1.6,z:3.1,mu:1.20,tq:T([800,95],[2500,135],[4400,152],[6000,140],[6800,105]),red:6800,g:[3.55,1.95,1.29,.97,.78],fd:4.45,cda:.62,br:6600,st:.60,cyl:4},
 taxi:{fx:1.43,m:1420,cg:.55,wb:2.79,tr:1.51,bf:.56,dr:0,R:0.33,f:1.35,z:2.7,mu:1.16,tq:T([700,140],[2200,185],[3600,190],[5200,165],[6000,125]),red:6000,g:[3.6,2.1,1.4,1.0,.75],fd:4.1,cda:.72,br:7600,st:.66,cyl:4},
 police:{fx:1.43,m:1560,cg:.52,wb:2.79,tr:1.5,bf:.54,dr:.3,R:0.33,f:1.7,z:3.4,mu:1.28,tq:T([800,260],[2000,350],[4400,365],[6000,330],[6800,250]),red:6800,g:[3.5,2.2,1.55,1.18,.94,.76],fd:3.9,cda:.70,br:9600,st:.62,cyl:6},
 van:{fx:1.35,m:1750,cg:.72,wb:2.57,tr:1.45,bf:.56,dr:0,R:0.335,f:1.35,z:2.8,mu:1.06,tq:T([800,180],[2200,235],[3600,240],[4800,205],[5400,150]),red:5400,g:[4.1,2.2,1.4,1.0,.76],fd:3.9,cda:1.05,br:8600,st:.62,cyl:4},
 sport:{fx:1.252,m:1380,cg:.42,wb:2.805,tr:1.94,bf:.47,dr:.12,R:.375,f:2.15,z:4.2,mu:1.24,tq:T([900,330],[2400,460],[4800,520],[6800,500],[7800,410]),red:7800,g:[3.15,2.05,1.50,1.17,.94,.78],fd:4.3,cda:.62,br:11500,st:.60,cyl:8,dn:.9},
 ambulance:{fx:1.62,m:2650,cg:.85,wb:3.17,tr:1.62,bf:.52,dr:0,R:0.35,f:1.4,z:2.9,mu:1.06,tq:T([700,300],[2000,390],[3400,395],[4400,340],[4900,240]),red:4900,g:[4.2,2.4,1.5,1.0,.76],fd:3.9,cda:1.5,br:12500,st:.62,cyl:6},
 truck:{fx:2.05,m:4200,cg:1.05,wb:3.8,tr:1.64,bf:.45,dr:0,R:.36,f:1.55,z:3.3,mu:.94,tq:T([600,340],[1500,430],[2400,430],[3000,370],[3400,240]),red:3400,g:[5.6,3.1,1.9,1.25,1.0,.76],fd:4.3,cda:3.1,br:21000,st:.68,cyl:4},
 bus:{fx:3.0,m:9200,cg:1.15,wb:5.3,tr:2.12,bf:.40,dr:0,R:.48,f:1.15,z:2.6,mu:.92,tq:T([500,800],[1200,1050],[1800,1050],[2300,860],[2600,560]),red:2600,g:[5.9,3.3,2.0,1.3,1.0,.78],fd:4.6,cda:5.0,br:62000,st:.78,cyl:6},
 moto:{fx:0.7,m:285,cg:.62,wb:1.38,bf:.49,R:.30,mu:1.28,tq:T([1500,52],[4000,74],[7000,92],[9500,98],[11500,78]),red:11500,g:[2.75,1.95,1.55,1.3,1.13,1.0],fd:5.3,cda:.46,br:1500,lean:.92,bike:1,cyl:4},
 scooter:{fx:0.62,m:190,cg:.55,wb:1.22,bf:.42,R:.24,mu:1.05,tq:T([2000,9.5],[4500,12],[7000,12.6],[8500,10.5],[9200,7]),red:9200,g:[13.5,9.2,6.6,5.0],fd:1.0,cda:.52,br:720,lean:.72,bike:1,cyl:1}};
const curve=(q,r)=>{if(r<=q[0][0])return q[0][1]*Math.max(.35,r/q[0][0]);for(let i=1;i<q.length;i++)if(r<q[i][0]){const t=(r-q[i-1][0])/(q[i][0]-q[i-1][0]);return q[i-1][1]+(q[i][1]-q[i-1][1])*t}return Math.max(0,q.at(-1)[1]*(1-(r-q.at(-1)[0])/900))};
// normalised tyre curve: 1 at s=1, falls towards .8 when sliding
const tyre=s=>Math.sin(1.36*Math.atan(2.15*s-.10*(2.15*s-Math.atan(2.15*s))))*1.002;
const KP=.105; // peak slip ratio
export class Body{
 constructor(type,x,y,z,a,v=0){const D=this.D=DYN[type];this.type=type;this.p=[x,y+D.cg,z];this.q=[0,Math.sin(a/2),0,Math.cos(a/2)];this.v=[Math.cos(a)*v,0,-Math.sin(a)*v];this.w=[0,0,0];this.gear=1;this.rpm=900;this.sh=0;this.st=0;this.th=0;this.bk=0;this.air=0;this.slip=0;this.jolt=0;this.load=0;
  if(D.bike){this.a=a;this.lean=0;this.lr=0;this.pit=0;this.pr=0;this.vy=0;this.sp=v;this.lat=0;this.y=y;this.fy=y;this.ry=y;this.rv=0;this.fv=0;this.wh=[{w:v/D.R,s:0,on:1,r:0},{w:v/D.R,s:0,on:1,r:0}];return}
  const lf=D.wb*(1-D.bf),lr=D.wb*D.bf,h=D.tr/2;this.wh=[[lf,-h,1],[lf,h,1],[-lr,-h,0],[-lr,h,0]].map(([X,Z,fr])=>{const Fz=D.m*G*(fr?D.bf:1-D.bf)/2,k=Math.pow(2*Math.PI*D.f*(fr?1:1.1),2)*Fz/G;return{X,Z,fr,Fz0:Fz,k,c:2*.38*Math.sqrt(k*Fz/G),cr:2*.62*Math.sqrt(k*Fz/G),w:v/D.R,cp:0,oc:0,r:0,s:0,sa:0,sr:0,on:1,F:Fz,y:0,I:.5*22*D.R*D.R*(D.m>3000?6:1)}});
  const L=D.wb*1.55,W=D.tr*1.12,H=1.25;this.I=[D.m*(W*W+H*H)/12*1.05,D.m*(L*L+W*W)/12*.92,D.m*(L*L+H*H)/12*.95]}
 rot(v){const[x,y,z,w]=this.q,[a,b,c]=v;const tx=2*(y*c-z*b),ty=2*(z*a-x*c),tz=2*(x*b-y*a);return[a+w*tx+y*tz-z*ty,b+w*ty+z*tx-x*tz,c+w*tz+x*ty-y*tx]}
 irot(v){const[x,y,z,w]=this.q;this.q=[-x,-y,-z,w];const r=this.rot(v);this.q=[x,y,z,w];return r}
 // engine torque at the wheels and automatic gearbox
 drive(dt,th,om,rev){const D=this.D;this.sh=Math.max(0,this.sh-dt);const R=rev?-D.g[0]*1.05:D.g[this.gear-1],rat=R*D.fd;const wr=Math.abs(om*rat)*9.549;const idle=D.cyl==1?1500:D.bike?1300:800;const slipClutch=Math.max(idle,Math.min(D.red*.42,idle+th*D.red*.36));const tg=Math.max(wr,this.gear==1||rev?slipClutch:idle);this.rpm+=(tg-this.rpm)*Math.min(1,dt*(this.sh>0?9:22));
  let tq=curve(D.tq,this.rpm)*th;if(this.rpm>D.red)tq=0;tq-=(1-th)*(D.tq[2][1]*.10+D.tq[2][1]*.13*this.rpm/D.red)*(wr>idle*1.05?1:0);if(this.sh>0)tq*=.08;
  if(!rev&&this.sh<=0){const up=D.red*(.52+.42*Math.pow(th,.7)),dn=D.red*(.22+.34*th);if(wr>up&&this.gear<D.g.length&&this.slip<1.4){this.gear++;this.sh=D.bike?.09:D.cyl==8?.10:.22;this.up=1}else if(this.gear>1&&wr<dn&&wr*D.g[this.gear-2]/D.g[this.gear-1]<D.red*.9){this.gear--;this.sh=.12;this.up=-1}}
  return tq*rat*.9}
 // inp: thr -1..1, steer -1..1 (left positive), hb handbrake, wet 0..1; gnd(x,z)
 step(dt,inp,gnd){if(this.D.bike)return this.bike(dt,inp,gnd);const D=this.D,n=Math.max(2,Math.ceil(dt/.0042)),h=dt/n;const F0=this.rot([1,0,0]),vx=this.v[0]*F0[0]+this.v[1]*F0[1]+this.v[2]*F0[2];this.sp=vx;
  // pedals: hold S to stop, then reverse
  let th=0,bk=0,rev=this.rev||0;if(inp.thr>0){if(vx<-.8)bk=inp.thr;else{rev=0;th=inp.thr}}else if(inp.thr<0){if(vx>1.0)bk=-inp.thr;else{rev=1;th=-inp.thr*.7}}if(rev&&vx>3)rev=0;this.rev=rev;this.th+=cl(th-this.th,-dt*7,dt*4.2);this.bk+=cl(bk-this.bk,-dt*9,dt*6);
  this.hbT=inp.hb?.45:Math.max(0,(this.hbT||0)-dt);
  // steering rack: speed-sensitive lock, returns by itself, helps catch a slide
  const av=Math.abs(vx),R0=this.rot([0,0,1]);const vl=this.v[0]*R0[0]+this.v[1]*R0[1]+this.v[2]*R0[2];const beta=av>4?Math.atan2(vl,av):0;const lock=D.st*(.13+.87/(1+Math.pow(av/11.5,1.55)));let tg=inp.steer*lock;if(vx>4)tg-=cl(beta,-.5,.5)*(Math.abs(inp.steer)>.1&&Math.sign(inp.steer)==Math.sign(beta)?.25:.72);const rate=(Math.abs(inp.steer)>.05?3.0:4.2)*(.45+.55/(1+av*.045));this.st+=cl(tg-this.st,-rate*dt,rate*dt);this.st=cl(this.st,-D.st,D.st);
  const wet=1-.17*(inp.wet||0);this.air=0;let sl=0,smk=0;this.jolt*=Math.exp(-dt*8);
  // road height under each wheel, enveloped over the tyre so kerbs are climbed, not teleported
  for(const W of this.wh){const c=this.rot([W.X,0,W.Z]);const x=this.p[0]+c[0],z=this.p[2]+c[2],e=D.R*.72,dp=D.R-Math.sqrt(D.R*D.R-e*e);const h0=gnd(x,z),h1=gnd(x+F0[0]*e,z+F0[2]*e)-dp,h2=gnd(x-F0[0]*e,z-F0[2]*e)-dp;const H=Math.max(h0,h1,h2);const fx=gnd(x+F0[0]*.6,z+F0[2]*.6),bx=gnd(x-F0[0]*.6,z-F0[2]*.6),rx=gnd(x+R0[0]*.5,z+R0[2]*.5),lx=gnd(x-R0[0]*.5,z-R0[2]*.5);const gf=cl((fx-bx)/1.2,-.45,.45),gr=cl((rx-lx)/1,-.45,.45);let N=[-gf*F0[0]-gr*R0[0],1,-gf*F0[2]-gr*R0[2]];if(Math.abs(fx+bx-2*h0)>.06||Math.abs(rx+lx-2*h0)>.06)N=[0,1,0];const l=Math.hypot(...N);W.N=N.map(v=>v/l);W.H=W.H===undefined||Math.abs(H-W.H)>.6?H:W.H;W.dH=(H-W.H)/n;W.Hn=H}
  for(let k=0;k<n;k++){const up=this.rot([0,1,0]),fw=this.rot([1,0,0]),rt=this.rot([0,0,1]);this.air=0;let F=[0,-D.m*G,0],M=[0,0,0];const ap=(f,r)=>{F[0]+=f[0];F[1]+=f[1];F[2]+=f[2];M[0]+=r[1]*f[2]-r[2]*f[1];M[1]+=r[2]*f[0]-r[0]*f[2];M[2]+=r[0]*f[1]-r[1]*f[0]};
   const wv=this.rot(this.w);const vv=Math.hypot(...this.v),kd=.5*1.2*D.cda*vv+D.m*G*.0125/Math.max(2,vv);F[0]-=this.v[0]*kd;F[1]-=this.v[1]*kd*.5;F[2]-=this.v[2]*kd;if(D.dn){const q=.5*1.2*D.dn*vx*vx;ap([-up[0]*q,-up[1]*q,-up[2]*q],fw.map(v=>v*-.15))}
   // differential: driven axle share, limited slip
   const om=[(this.wh[0].w+this.wh[1].w)/2,(this.wh[2].w+this.wh[3].w)/2];const esc=!inp.hb&&Math.abs(beta)>.42&&av>7?.35:1;const dT=this.drive(h,this.th*esc,om[0]*D.dr+om[1]*(1-D.dr),rev);
   for(let i=0;i<4;i++){const W=this.wh[i],o=this.wh[i^1];W.H+=W.dH;const r=this.rot([W.X,-(D.cg-D.R),W.Z]);const hy=this.p[1]+r[1];let cp=(W.H+D.R-hy)/Math.max(.35,up[1]);W.cp=cp;const pv=[this.v[0]+wv[1]*r[2]-wv[2]*r[1],this.v[1]+wv[2]*r[0]-wv[0]*r[2],this.v[2]+wv[0]*r[1]-wv[1]*r[0]];let Fz=0;W.on=cp>-.13;
    if(W.on){const N=W.N,vn=pv[0]*N[0]+pv[1]*N[1]+pv[2]*N[2]-W.dH/h*.6;Fz=W.Fz0+W.k*cp-(vn<0?W.c:W.cr)*vn+(cp-o.cp)*W.k*(W.fr?.55:.32);if(cp>.09)Fz+=(cp-.09)*W.k*9-Math.min(0,vn)*W.c*2;Fz=cl(Fz,0,W.Fz0*6.5);
     const sa=W.fr?this.st*(1+(W.Z<0?1:-1)*this.st*.12):0,cs=Math.cos(sa),sn=Math.sin(sa);let d=[fw[0]*cs-rt[0]*sn,fw[1]*cs-rt[1]*sn,fw[2]*cs-rt[2]*sn];const dn=d[0]*N[0]+d[1]*N[1]+d[2]*N[2];d=[d[0]-N[0]*dn,d[1]-N[1]*dn,d[2]-N[2]*dn];const dl=Math.hypot(...d)||1;d=d.map(v=>v/dl);const s=[d[1]*N[2]-d[2]*N[1],d[2]*N[0]-d[0]*N[2],d[0]*N[1]-d[1]*N[0]];
     const vl=pv[0]*d[0]+pv[1]*d[1]+pv[2]*d[2],vs=pv[0]*s[0]+pv[1]*s[1]+pv[2]*s[2];const mu=D.mu*wet*(1-.10*(Fz/W.Fz0-1)*.55)*(inp.grass?.62:1);const AP=(D.m>3000?.115:.098)*(W.fr?1.10:.90);const vr=Math.max(Math.abs(vl),2.4);
     const sx=om=>(om*D.R-vl)/vr/KP,sy=-vs/vr/AP;
     // torque on the wheel: engine, brakes with anti-lock, handbrake on the rear
     let Tw=dT*(W.fr?D.dr:1-D.dr)/2;const lsd=(o.w-W.w)*(W.fr?14:38)*(D.m/1300)*(W.fr?D.dr>0?1:0:D.dr<1?1:0);Tw+=cl(lsd,-900,900);if(!inp.hb&&Math.abs(Tw)>0){const lim=mu*Fz*D.R*(D.cyl==8?1.35:1.12);Tw=cl(Tw,-lim,lim)}
     const S0=Math.hypot(sx(W.w),sy)+1e-6,mag=mu*Fz*tyre(S0);let fx=mag*sx(W.w)/S0;const J=mu*Fz*tyre(S0)/S0*D.R/vr/KP;let wn=(W.w+h/W.I*(Tw-D.R*(fx-J*W.w)))/(1+h/W.I*D.R*J);
     let Tb=this.bk*D.br*D.R*(W.fr?.33:.17)*1.0;if(!inp.hb||W.fr){const sl_=(wn*D.R-vl)/vr;if(this.bk>.1&&Math.abs(vl)>2.5&&sl_*Math.sign(vl)<-.10)Tb*=.12}if(inp.hb&&!W.fr)Tb+=D.m*G*D.R*1.1;const dw=h*Tb/W.I;wn=Math.abs(wn)<=dw?0:wn-Math.sign(wn)*dw;
     W.w=wn;const a=sx(wn),S=Math.hypot(a,sy)+1e-6,mg=mu*Fz*tyre(S);fx=mg*a/S;let fy=mg*sy/S;
     if(vv<1.2&&this.bk<.05&&this.th<.02&&!inp.thr){fx*=.5}W.sr=a;W.sa=sy;W.s=S;W.F=Fz;W.sv=Math.hypot(wn*D.R-vl,vs);
     // forces act a little above the contact patch: roll centre
     const rc=[r[0]-up[0]*(D.R-.06*0),r[1]-up[1]*D.R+D.cg*.22,r[2]-up[2]*D.R];ap([N[0]*Fz,N[1]*Fz,N[2]*Fz],rc);ap([d[0]*fx+s[0]*fy,d[1]*fx+s[1]*fy,d[2]*fx+s[2]*fy],rc);
     if(S>1.35&&W.sv>2.2)sl=Math.max(sl,Math.min(3,S)*Math.min(1,W.sv/7))}else{this.air++;W.F=0;W.s=0;W.w+=h*dT*(W.fr?D.dr:1-D.dr)/2/W.I;W.w*=1-h*.4;if(inp.hb&&!W.fr)W.w*=.9}W.r+=W.w*h}
   // integrate
   for(let i=0;i<3;i++)this.v[i]+=F[i]/D.m*h;if(Math.hypot(...this.v)<.35&&!inp.thr&&!this.air){const f=1-Math.min(1,h*14);this.v[0]*=f;this.v[2]*=f;this.w[1]*=f}
   const Mb=this.irot(M),I=this.I,w=this.w;
   // stability control: brakes single wheels so the car turns as much as the steering asks for, no more
   if(!this.air&&av>3){const yr=vx*Math.tan(this.st)/(D.wb*(1+vx*vx/520)),lim=D.mu*wet*G*.96/av,ref=cl(yr,-lim,lim),k=inp.hb?0:this.hbT>0?1.2:5.5;Mb[1]+=(ref-w[1])*I[1]*k;if(!inp.hb){const q=-vl*(this.hbT>0?.8:2.6)*h;for(const i of[0,2])this.v[i]+=R0[i]*q*Math.min(1,Math.abs(vl)/1.2)}}const L=[I[0]*w[0],I[1]*w[1],I[2]*w[2]];const gy=[w[1]*L[2]-w[2]*L[1],w[2]*L[0]-w[0]*L[2],w[0]*L[1]-w[1]*L[0]];for(let i=0;i<3;i++)w[i]+=(Mb[i]-gy[i])/I[i]*h;const dmp=1-h*(this.air>=4?.15:.35);w[0]*=dmp;w[1]*=dmp;w[2]*=dmp;
   for(let i=0;i<3;i++)this.p[i]+=this.v[i]*h;const o=this.rot(w),[a,b,c,e]=this.q,q=[a+.5*h*(o[0]*e+o[1]*c-o[2]*b),b+.5*h*(o[1]*e+o[2]*a-o[0]*c),c+.5*h*(o[2]*e+o[0]*b-o[1]*a),e-.5*h*(o[0]*a+o[1]*b+o[2]*c)];const l=Math.hypot(...q);this.q=q.map(v=>v/l);
   // floor pan and roof against the road
   const uy=this.rot([0,1,0])[1];for(const[X,Y,Z]of[[D.wb*.78,-D.cg+.14,D.tr*.5],[D.wb*.78,-D.cg+.14,-D.tr*.5],[-D.wb*.75,-D.cg+.16,D.tr*.5],[-D.wb*.75,-D.cg+.16,-D.tr*.5],...(uy<.6?[[.3,.9,D.tr*.4],[.3,.9,-D.tr*.4],[-1,.85,D.tr*.4],[-1,.85,-D.tr*.4]]:[])]){const r=this.rot([X,Y,Z]),g=this.gm??(this.gm=0);const gy=gnd(this.p[0]+r[0],this.p[2]+r[2]),d=gy-(this.p[1]+r[1]);if(d>0){const wv=this.rot(this.w),vy=this.v[1]+wv[2]*r[0]-wv[0]*r[2];const j=cl(d*D.m*260-vy*D.m*9,0,D.m*90)*h;const f=[-this.v[0]*.5,0,-this.v[2]*.5];const J=[f[0]*j/ (1+Math.hypot(...this.v)),j,f[2]*j/(1+Math.hypot(...this.v))];for(let i=0;i<3;i++)this.v[i]+=J[i]/D.m;const m=this.irot([r[1]*J[2]-r[2]*J[1],r[2]*J[0]-r[0]*J[2],r[0]*J[1]-r[1]*J[0]]);for(let i=0;i<3;i++)this.w[i]+=m[i]/I[i];if(vy<-1.5)this.jolt=Math.max(this.jolt,-vy)}}}
  this.slip=sl;const f=this.rot([1,0,0]);this.a=Math.atan2(-f[2],f[0]);this.sp=this.v[0]*f[0]+this.v[1]*f[1]+this.v[2]*f[2];this.up=this.rot([0,1,0])[1];this.load=this.th;
  if(this.up<.25&&Math.hypot(...this.v)<1.5){this.flip=(this.flip||0)+dt;if(this.flip>1.6){this.flip=0;const a=this.a;this.q=[0,Math.sin(a/2),0,Math.cos(a/2)];this.p[1]+=1;this.w=[0,0,0]}}else this.flip=0}
 // model matrix (origin on the road under the middle of the car), column-major
 mat(m){const D=this.D;if(D.bike){const lf=D.wb*(1-D.bf),lr=D.wb*D.bf,ca=Math.cos(this.a),sa=-Math.sin(this.a);const sl=Math.atan2(this.fy-this.ry,D.wb),st=this.sto||0,p=sl+this.pit-st,front=st>.001;const px=this.p[0]+(front?ca*lf:-ca*lr),pz=this.p[2]+(front?sa*lf:-sa*lr),py=front?this.fy:this.ry;const L=-this.lean,cp=Math.cos(p),sp=Math.sin(p),cl_=Math.cos(L),sl_=Math.sin(L);const f=[ca*cp,sp,sa*cp];const u0=[-ca*sp,cp,-sa*sp],r0=[-sa,0,ca];const u=u0.map((v,i)=>v*cl_+r0[i]*sl_),r=r0.map((v,i)=>v*cl_-u0[i]*sl_);const ox=front?-D.fx:D.wb-D.fx;this.f=f;m.set(f[0],u[0],r[0],px+f[0]*ox,f[1],u[1],r[1],py+f[1]*ox,f[2],u[2],r[2],pz+f[2]*ox,0,0,0,1);return m}
  const f=this.f=this.rot([1,0,0]),u=this.rot([0,1,0]),r=this.rot([0,0,1]),o=this.rot([D.wb*(1-D.bf)-D.fx,-D.cg,0]);m.set(f[0],u[0],r[0],this.p[0]+o[0],f[1],u[1],r[1],this.p[1]+o[1],f[2],u[2],r[2],this.p[2]+o[2],0,0,0,1);return m}
 // horizontal contact impulse at an offset from the centre; returns closing speed
 hit(nx,nz,rx,rz,e=.18,mu=.32,om=Infinity,ovx=0,ovz=0){const m=this.D.m;if(this.D.bike){const vn=(this.v[0]-ovx)*nx+(this.v[2]-ovz)*nz;if(vn>=0)return 0;const k=om==Infinity?1:om/(om+m);this.v[0]-=nx*vn*(1+e)*k;this.v[2]-=nz*vn*(1+e)*k;return-vn}
  const wy=this.rot(this.w)[1],Iy=this.I[1];const vx=this.v[0]+wy*rz-ovx,vz=this.v[2]-wy*rx-ovz;const vn=vx*nx+vz*nz;if(vn>=0)return 0;const c=rz*nx-rx*nz,im=1/m+(om==Infinity?0:1/om);const j=-(1+e)*vn/(im+c*c/Iy);const tx=-nz,tz=nx,vt=vx*tx+vz*tz,ct=rz*tx-rx*tz;const jt=cl(-vt/(im+ct*ct/Iy),-mu*j,mu*j);this.v[0]+=(nx*j+tx*jt)/m;this.v[2]+=(nz*j+tz*jt)/m;const dw=(c*j+ct*jt)/Iy;const b=this.irot([0,dw,0]);for(let i=0;i<3;i++)this.w[i]+=b[i];this.J=[nx*j+tx*jt,nz*j+tz*jt];return-vn}
 bike(dt,inp,gnd){const D=this.D,n=Math.max(2,Math.ceil(dt/.006)),h=dt/n;const wet=1-.34*(inp.wet||0);let ca=Math.cos(this.a),sa=-Math.sin(this.a);let v=this.v[0]*ca+this.v[2]*sa,l=-this.v[0]*sa+this.v[2]*ca;let th=0,bk=0,rev=this.rev||0;if(inp.thr>0){if(v<-.5)bk=inp.thr;else{rev=0;th=inp.thr}}else if(inp.thr<0){if(v>.8)bk=-inp.thr;else{rev=1;th=.0}}this.rev=rev;this.th+=cl(th-this.th,-dt*8,dt*4.5);this.bk+=cl(bk-this.bk,-dt*9,dt*4.5);
  const lf=D.wb*(1-D.bf),lr=D.wb*D.bf;const gx=this.p[0],gz=this.p[2];const hf=()=>{const x=this.p[0]+ca*lf,z=this.p[2]+sa*lf,e=D.R*.7;return Math.max(gnd(x,z),gnd(x+ca*e,z+sa*e)-.29*D.R)},hr=()=>{const x=this.p[0]-ca*lr,z=this.p[2]-sa*lr,e=D.R*.7;return Math.max(gnd(x,z),gnd(x+ca*e,z+sa*e)-.29*D.R)};const Hf=hf(),Hr=hr();const slope=Math.atan2(Hf-Hr,D.wb);let sl=0;this.air=0;
  for(let k=0;k<n;k++){const W=this.wh;const T=rev?0:this.drive(h,this.th,W[1].w,0);
   // axle loads with longitudinal transfer; the ends can leave the ground
   const onR=this.ry<=Hr+.03,onF=this.fy<=Hf+.03&&this.pit<.04;const ax=this.ax||0;const tr=D.m*ax*D.cg/D.wb;let Fr=onR?cl(D.m*G*(1-D.bf)+tr,0,D.m*G*1.25):0,Ff=onF?cl(D.m*G*D.bf-tr,0,D.m*G*1.25):0;const mu=D.mu*wet;
   // lean follows the bars: the rider sets a lean, the machine rolls into it
   const sp=Math.max(0,v),lm=D.lean*(.25+.75*cl(sp/9,0,1))*(inp.wet>.5?.8:1);const tg=inp.steer*lm*cl(sp/4,0,1);const kk=onR||onF?46:4;this.lr+=((tg-this.lean)*kk-this.lr*11.5)*h;this.lean+=this.lr*h;
   const need=G*Math.tan(cl(this.lean,-1.05,1.05));const cap=mu*G*.98;const useX=Math.abs(this.fxr||0)/(D.m*G);const latc=Math.sqrt(Math.max(.05,cap*cap-(useX*G)**2*.8));const ay=(onR||onF)?cl(need,-latc,latc):0;const yr=sp>1.2?ay/Math.max(3.5,sp):inp.steer*sp*.9+(rev?-inp.steer*Math.abs(v)*.8:0);this.a+=yr*h;if(Math.abs(need)>latc*1.02){l+=Math.sign(need)*(Math.abs(need)-latc)*h*.9;sl=Math.max(sl,1.2)}
   const grip=(onR||onF)?cl(1-h*9*wet,0,1):1;l*=grip;
   // tyres along the road
   const vr=Math.max(Math.abs(v),2),fxw=(w,Fz)=>{const s=(w*D.R-v)/vr/.13;return[mu*Fz*tyre(Math.abs(s))*Math.sign(s),s]};let Fx=0;const I=.42;for(const[i,Fz,on]of[[0,Ff,onF],[1,Fr,onR]]){let Tq=i?Math.min(T,mu*Fz*D.R*1.25+(on?0:60)):0;const[f0,s0]=fxw(W[i].w,Fz);const J=on?mu*Fz*tyre(Math.abs(s0)+1e-4)/(Math.abs(s0)+1e-4)*D.R/vr/.13:0;let wn=(W[i].w+h/I*(Tq-D.R*(f0-J*W[i].w)))/(1+h/I*D.R*J);let Tb=this.bk*D.br*(i?.32:.68)*D.R*1.6;if(!(inp.hb&&i)&&Math.abs(v)>2&&(wn*D.R-v)/vr<-.10)Tb*=.15;if(inp.hb&&i)Tb=D.m*G*D.R;const dw=h*Tb/I;wn=Math.abs(wn)<=dw?0:wn-Math.sign(wn)*dw;W[i].w=wn;const[f,s]=fxw(wn,Fz);W[i].s=Math.abs(s);W[i].sv=Math.abs(wn*D.R-v);W[i].on=on?1:0;W[i].r+=wn*h;if(on)Fx+=f;if(on&&Math.abs(s)>1.6&&W[i].sv>2)sl=Math.max(sl,1.3)}
   this.fxr=Fx;const drag=.5*1.2*D.cda*v*Math.abs(v)+(onR||onF?D.m*G*.016*Math.sign(v)*Math.min(1,Math.abs(v)):0);const a=(Fx-drag)/D.m-((onR||onF)?G*Math.sin(slope):0);this.ax=(this.ax||0)+((Fx/D.m)-(this.ax||0))*Math.min(1,h*18);v+=a*h;if(rev)v+=(-1.6*(-inp.thr)-v)*Math.min(1,h*2.5);if(!inp.thr&&Math.abs(v)<.3)v*=1-Math.min(1,h*8);
   // wheelie / stoppie
   const Mp=onR?D.m*(this.ax*D.cg-G*(D.bf*D.wb)*Math.cos(this.pit)):0;if(this.pit>0||Mp>0){this.pr+=(Mp/(D.m*(.55+D.cg*D.cg))-this.pr*2.2)*h;this.pit+=this.pr*h;if(this.pit>.95){this.pit=.95;this.pr=Math.min(0,this.pr)}if(this.pit<=0){this.pit=0;this.pr=0}if(this.pit>.10)this.th=Math.min(this.th,Math.max(.12,.9-this.pit*3.2-Math.abs(this.lean)*.5))}
   const Ms=onF?D.m*(-this.ax*D.cg-G*((1-D.bf)*D.wb)):0;if(this.pit<=0&&(Ms>0||(this.sto||0)>0)){this.sr=(this.sr||0)+(Ms/(D.m*(.55+D.cg*D.cg))-(this.sr||0)*2.5)*h;this.sto=Math.max(0,(this.sto||0)+this.sr*h);if(this.sto>.4){this.sto=.4;this.sr=0}if(this.sto<=0)this.sr=0}
   // each axle rides on its own spring and can fly
   for(const[y,vy,H]of[['fy','fv',Hf],['ry','rv',Hr]]){this[vy]-=G*h;this[y]+=this[vy]*h;if(this[y]<=H){const imp=-this[vy];if(imp>1.2)this.jolt=Math.max(this.jolt,imp);const d=H-this[y];this[y]+=d*Math.min(1,h*26);this[vy]=Math.max(this[vy],Math.min(d*18,7))}else if(this[y]-H<.05&&this[vy]<.4)this[y]+=(H-this[y])*Math.min(1,h*14)}
   ca=Math.cos(this.a);sa=-Math.sin(this.a);this.v[0]=ca*v-sa*l;this.v[2]=sa*v+ca*l;this.p[0]+=this.v[0]*h;this.p[2]+=this.v[2]*h;if(!onR&&!onF)this.air=2}
  this.jolt*=Math.exp(-dt*8);this.sp=v;this.lat=l;this.slip=sl;this.st=cl(this.lean*.16+inp.steer*.32/(1+Math.abs(v)*.7),-.5,.5);this.load=this.th;this.up=1;this.y=(this.fy*lr+this.ry*lf)/D.wb;this.p[1]=this.y+D.cg;this.fT=Math.abs(l)>5.5&&Math.abs(v)>4?(this.fT||0)+dt:0;this.fall=this.fT>.4}
}
