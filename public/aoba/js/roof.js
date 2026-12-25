// What the rain can fall on: the highest surface round the camera, seen from straight above. Drops stop at it, splashes sit on it, and nothing falls under a roof
import * as THREE from 'three';
const N=384,S=64,R=112; // texels, metres across, texels read back round the camera
export class Roof{
 constructor(w){this.w=w;this.rt=new THREE.WebGLRenderTarget(N,N,{type:THREE.HalfFloatType,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,generateMipmaps:false});this.cam=new THREE.OrthographicCamera(-S/2,S/2,S/2,-S/2,1,320);this.cam.up.set(0,0,-1);
  this.mat=new THREE.ShaderMaterial({side:THREE.DoubleSide,vertexShader:'varying float h;void main(){vec4 p=vec4(position,1.);\n#ifdef USE_INSTANCING\np=instanceMatrix*p;\n#endif\np=modelMatrix*p;h=p.y;gl_Position=projectionMatrix*viewMatrix*p;}',fragmentShader:'varying float h;void main(){gl_FragColor=vec4(h+50.,0.,0.,1.);}'});
  this.U={tRf:{value:this.rt.texture},rC:{value:new THREE.Vector3(0,0,0)},cB:{value:new THREE.Vector4()},cS:{value:new THREE.Vector4()}};this.keep=new Map();this.t=0;this.on=0;this.buf=null}
 // buildings and ground only: no leaves, wires, people, cars or effects
 skip(o){const w=this.w,e=w.env;if(o.isLight||o.isLine||o.isPoints||o.isCamera||[e.sky,e.rainM,e.splash,e.pools].includes(o)||(e.dyn||[]).includes(o)||/wire/.test(o.name))return true;if(this.keep.has(o))return this.keep.get(o);let bad=false;const m=o.material&&!Array.isArray(o.material)?o.material:null;
  if(m){let k='';try{k=m.customProgramCacheKey()}catch(q){}if(k.length>60)k='';bad=/ub1|^cgl|^gt|plm|cst.*w/.test(k)||/leaf|bark|card/i.test(m.name||'')||w.trMats.has(m)||(m.isShaderMaterial&&m.transparent)||m.colorWrite===false}else o.traverse(q=>{if(q.isSkinnedMesh)bad=true});this.keep.set(o,bad);return bad}
 draw(c){const w=this.w,r=w.r,sc=w.scene;if(!w.trMats){w.trMats=new Set();for(const T of w.city.trees)for(const k of['l0','w0','l1'])w.trMats.add(T[k].m.material)}
  const na=w.nearAll;w.nearAll=36;w.city.update(0,true);w.isl?.update?.(0,0);const hid=[];for(const o of sc.children)if(o.visible&&this.skip(o)){o.visible=false;hid.push(o)}
  // glass roofs keep the rain out too: a stand-in that is only drawn here
  if(!this.gls){this.gls=new THREE.Mesh(new THREE.BoxGeometry(68,.4,42),this.mat);this.gls.position.set(1140,14.2,45);this.gls.updateMatrixWorld();sc.add(this.gls)}this.gls.visible=true;
  this.cam.position.set(c.x,190,c.z);this.cam.lookAt(c.x,0,c.z);this.cam.updateMatrixWorld();const t=r.getRenderTarget(),a=r.autoClear,sn=r.shadowMap.needsUpdate,sa=r.shadowMap.autoUpdate,cc=r.getClearColor(new THREE.Color()),ca=r.getClearAlpha();r.shadowMap.needsUpdate=r.shadowMap.autoUpdate=false;r.autoClear=true;r.setClearColor(0,0);sc.overrideMaterial=this.mat;r.setRenderTarget(this.rt);r.render(sc,this.cam);sc.overrideMaterial=null;
  const x0=(N-R)/2,b=new Uint16Array(R*R*4),q={x:c.x,z:c.z,b,ok:0};r.readRenderTargetPixelsAsync(this.rt,x0,x0,R,R,b).then(()=>{q.ok=1;this.buf=q}).catch(()=>{});
  r.setRenderTarget(t);r.autoClear=a;r.setClearColor(cc,ca);r.shadowMap.needsUpdate=sn;r.shadowMap.autoUpdate=sa;this.gls.visible=false;for(const o of hid)o.visible=true;w.nearAll=na;w.city.update(0,true);this.U.rC.value.set(c.x,c.z,S)}
 // height of the highest surface over a point, or null when it is not known
 at(x,z){const q=this.buf;if(!q)return null;const i=Math.floor((x-q.x)/S*N+R/2),j=Math.floor((q.z-z)/S*N+R/2);if(i<0||j<0||i>=R||j>=R)return null;const v=THREE.DataUtils.fromHalfFloat(q.b[(j*R+i)*4]);return v?v-50:-50}
 over(x,y,z){const h=this.at(x,z);return h===null?null:h>y+1.7}
 update(dt){const w=this.w,e=w.env,c=e.cam.position;if(e.rain<.02||w.ug){this.on=0;w.roofed=false;return}const p=this.U.rC.value;this.t-=dt;if(!this.on||Math.abs(c.x-p.x)>7||Math.abs(c.z-p.y)>7||this.t<0){const far=!this.on||Math.hypot(c.x-p.x,c.z-p.y)>18;this.on=1;this.t=far?.12:2.5;this.draw(c)}
  const o=this.over(w.pl.x,w.pl.y,w.pl.z);if(o!==null)w.roofed=o;const k=w.inCar;if(k&&!k.bike){this.U.cB.value.set(k.x,k.z,Math.cos(k.a),Math.sin(k.a));this.U.cS.value.set(k.l*.5,(k.w||1.8)*.5,k.y+(k.h||1.5)-.02,1)}else this.U.cS.value.w=0}
}
// 1 where the point is in the open air: on or above the highest surface and outside the car being driven
export const ROOFG=`uniform sampler2D tRf;uniform vec3 rC;uniform vec4 cB,cS;float roofH(vec2 q){vec2 u=vec2((q.x-rC.x)/rC.z+.5,.5-(q.y-rC.y)/rC.z);return rC.z>0.?texture2D(tRf,u).r-50.:-50.;}
 float openAir(vec3 p){float o=step(roofH(p.xz)-.02,p.y);if(cS.w>.5){vec2 d=p.xz-cB.xy;vec2 l=vec2(d.x*cB.z-d.y*cB.w,d.x*cB.w+d.y*cB.z);if(abs(l.x)<cS.x&&abs(l.y)<cS.y&&p.y<cS.z)o=0.;}return o;}`;
