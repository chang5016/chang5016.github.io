// How a person carries and points what is in their hands: both arms, shoulders, head and footwork. Works on top of whatever clip is playing.
import * as THREE from 'three';
import {Cockpit} from './cockpit.js';
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),cl=THREE.MathUtils.clamp,UP=V(0,1,0),S=u=>{u=cl(u,0,1);return u*u*(3-2*u)};
const grip=Cockpit.prototype.grip,turn=Cockpit.prototype.turn;
// where the hands go on each silhouette (its own frame: z forward)
const H={pistol:{r:[0,-.015,-.004],l:[0,-.032,.012]},smg:{r:[0,-.028,0],l:[0,.012,.155],butt:-.22},shotgun:{r:[0,-.004,-.095],l:[0,.012,.245],butt:-.30}};
// me: figure, T: object, kind, a: 0 low ready .. 1 on target, yaw/pitch of the aim, o:{rec, rel 0..1 through a reload, run, t, leg}
export function hold(me,T,kind,a,yaw,pitch,o={}){const h=H[kind],lg=kind!='pistol',b=me.b,t=o.t||0;if(!b.R_Hand||!b.Spine1)return null;me.g.updateMatrixWorld(true);const A=S(a),run=o.run||0,fw=me.dir(0,0,1),sd=me.dir(1,0,0),cp=Math.cos(pitch),d=V(Math.sin(yaw)*cp,Math.sin(pitch),Math.cos(yaw)*cp);
 // planted stance: left foot leads, weight a little forward, knees soft
 if(o.still>.01&&b.Bip01&&b.L_Foot){const k=o.still*A,L=b.L_Foot.getWorldPosition(V()),R=b.R_Foot.getWorldPosition(V()),g=me.g.position,w=b.Bip01.getWorldPosition(V());w.y-=.05*k;w.addScaledVector(fw,.02*k);b.Bip01.parent.worldToLocal(w);b.Bip01.position.copy(w);me.g.updateMatrixWorld(true);const hl=L.y,hr=R.y,tl=g.clone().addScaledVector(sd,.15).addScaledVector(fw,.17),tr=g.clone().addScaledVector(sd,-.16).addScaledVector(fw,-.20);tl.y=hl;tr.y=hr;me.ik('L_Thigh','L_Calf','L_Foot',L.lerp(tl,k),fw.clone().addScaledVector(sd,.15));me.ik('R_Thigh','R_Calf','R_Foot',R.lerp(tr,k),fw.clone().addScaledVector(sd,-.35));me.g.updateMatrixWorld(true)}
 // hips follow the feet, chest follows the sights
 const bl=lg?-.55:-.16;turn(me,'Spine1',UP,bl*A+(lg?-.25:0)*(1-A)*(1-run));turn(me,'Spine1',sd,(.13+.05*(o.crouch||0))*A+.03);turn(me,'Spine2',sd,-pitch*.45*A);
 const nb=me.b.Neck||me.b.Head;turn(me,'Neck',UP,-bl*A*.9);turn(me,'Head',sd,(-pitch*.45+(lg?.05:.02))*A+.05*(1-A));if(lg)turn(me,'Head',d,.17*A);
 const eye=b.Head.getWorldPosition(V()).addScaledVector(UP,.075).addScaledVector(d,.085),rt=V().crossVectors(d,UP).normalize(),up=V().crossVectors(rt,d),sR=b.R_UpperArm.getWorldPosition(V()),sL=b.L_UpperArm.getWorldPosition(V()),ch=sR.clone().add(sL).multiplyScalar(.5);
 const sw=.0035*Math.sin(t*1.7)+.002*Math.sin(t*4.1),rec=o.rec||0;
 // on target
 const pA=lg?sR.clone().addScaledVector(UP,.025).addScaledVector(d,.055-h.butt-rec*1.1).addScaledVector(rt,-.045):eye.clone().addScaledVector(d,.455-rec*1.5).addScaledVector(up,-.066).addScaledVector(rt,.008);pA.addScaledVector(up,sw).addScaledVector(rt,sw*.7);const dA=d.clone().addScaledVector(up,rec*2.4).normalize();
 // low ready: muzzle down in front of the body
 const bob=.012*Math.sin(t*(o.step||2.2));const pB=ch.clone().addScaledVector(fw,lg?.17:.24).addScaledVector(UP,(lg?-.24:-.36)+bob).addScaledVector(sd,lg?-.10:-.02),dB=lg?fw.clone().multiplyScalar(.50).addScaledVector(sd,.62).addScaledVector(UP,-.55):fw.clone().multiplyScalar(.62).addScaledVector(UP,-.76).addScaledVector(sd,.10);dB.normalize();
 const p=pB.lerp(pA,A).addScaledVector(fw,.05*Math.sin(Math.PI*A)),z=dB.lerp(dA,A).normalize();
 // reload: tip it up in front of the chest, off hand fetches and seats a new magazine
 const r=o.rel??-1;let lk=1,lt=null;if(r>=0){const q=Math.min(1,r*6)*Math.min(1,(1-r)*6);p.lerp(ch.clone().addScaledVector(fw,.30).addScaledVector(UP,-.10).addScaledVector(sd,-.05),q*.75);z.addScaledVector(UP,.55*q).addScaledVector(sd,.30*q).normalize();const u=cl((r-.10)/.75,0,1),belt=b.Pelvis.getWorldPosition(V()).addScaledVector(sd,.17).addScaledVector(fw,.09).addScaledVector(UP,.05);lt=[belt,Math.sin(Math.PI*u)**.7]}
 // roll: level when aiming, canted when low
 const x=V().crossVectors(UP,z).normalize(),y=V().crossVectors(z,x),cant=(lg?-.25:.12)*(1-A)+(r>=0?-.5*Math.min(1,r*6)*Math.min(1,(1-r)*6):0);x.applyAxisAngle(z,cant);y.applyAxisAngle(z,cant);
 T.position.copy(p);T.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z));T.updateMatrixWorld(true);T.visible=true;const at=q=>V(...q).applyQuaternion(T.quaternion).add(p);
 // x is the figure's left when pointing forward
 const P=at(h.r),fR=z.clone().multiplyScalar(.90).addScaledVector(y,lg?-.30:-.18).addScaledVector(x,.10),nR=x.clone().addScaledVector(z,-.05);grip(me,'R',P,fR,nR,1,.92,o.fire?.25:.55);
 if(run<.5||lg){let Q=at(h.l),fL,nL;if(lg){fL=z.clone().multiplyScalar(.55).addScaledVector(x,-.62).addScaledVector(y,.30);nL=y.clone().addScaledVector(x,-.25)}else{fL=z.clone().multiplyScalar(.86).addScaledVector(x,-.34).addScaledVector(y,-.30);nL=x.clone().multiplyScalar(-1).addScaledVector(z,.10);Q.addScaledVector(x,.014)}if(lt){Q=Q.lerp(lt[0],lt[1]);fL.lerp(V(0,-1,0).addScaledVector(fw,.3),lt[1]);nL.lerp(sd.clone().multiplyScalar(-1),lt[1])}grip(me,'L',Q,fL,nL,lk,lt?.75:lg?.9:1.05)}
 return p.clone().addScaledVector(y,.045).addScaledVector(z,T.userData.tip||.15)}
