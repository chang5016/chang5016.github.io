// Materials: scanned PBR textures + shared shader patches (weathering, wet surfaces, puddle reflections, wind)
import * as THREE from 'three';
export const Q={shade:'full'};
const LFB=THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );','getDirectionalLightInfo( directionalLight, directLight );directLight.color*=smoothstep(.01,.14,dot(normalize(vNormal),directLight.direction)*(gl_FrontFacing?1.:-1.));');
// a single broken pixel must never reach the reflections or the picture
THREE.ShaderChunk.opaque_fragment+='\n{vec3 q=gl_FragColor.rgb;gl_FragColor.rgb=vec3(q.r>=0.&&q.r<200.?q.r:q.r>=200.?200.:0.,q.g>=0.&&q.g<200.?q.g:q.g>=200.?200.:0.,q.b>=0.&&q.b<200.?q.b:q.b>=200.?200.:0.);}\n';
export const G={uCube:{value:null},uAmbS:{value:new THREE.Color()},uAmbG:{value:new THREE.Color()},uHA:{value:Array.from({length:8},()=>new THREE.Vector4())},uHB:{value:Array.from({length:8},()=>new THREE.Vector4())},uHC:{value:Array.from({length:8},()=>new THREE.Vector4())},uTime:{value:0},uWet:{value:0},uRain:{value:0},uNight:{value:0},uPower:{value:1},uWind:{value:.35},uQuake:{value:0},uNoise:{value:null},uRefl:{value:null},uReflOn:{value:0},uPrA:{value:null},uPrB:{value:null},uLMB:{value:null},tRm:{value:null},uCA:{value:null},uCB:{value:null},uRM:{value:new THREE.Matrix4()},uRes:{value:new THREE.Vector2(1,1)}};
const TL=new THREE.TextureLoader();let aniso=8;const F=false;export const TX=[];let texMax=4096;
const fit=t=>{const src=t.userData.src||(t.userData.src=t.image);if(!src||!src.width)return;const m=Math.max(src.width,src.height),k=Math.min(1,(t.userData.big?texMax*2:texMax)/m),w=Math.round(src.width*k);if((t.image.width|0)==w)return;t.dispose();if(k==1)t.image=src;else{const c=document.createElement('canvas');c.width=w;c.height=Math.round(src.height*k);const x=c.getContext('2d',{alpha:true});x.imageSmoothingQuality='high';x.drawImage(src,0,0,c.width,c.height);t.image=c}t.needsUpdate=true};
export function texQuality(max,an){texMax=max;aniso=an;for(const t of TX){if(t.anisotropy!=an&&!t.userData.keep){t.anisotropy=an;t.needsUpdate=true}if(!t.userData.keep)fit(t)}}
export function setAniso(n){aniso=n}
export function tex(n,srgb,rep=true){const t=TL.load('t/'+n+'.webp');t.wrapS=t.wrapT=rep?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping;t.anisotropy=aniso;t.flipY=F;if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.userData.keep=/^(lm_|pr_|ct_|noise)/.test(n);t.userData.big=/^(signs|win|car_)/.test(n);TX.push(t);return t}
export async function texA(n,srgb,rep){const t=await TL.loadAsync('t/'+n+'.webp');t.wrapS=t.wrapT=rep?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping;t.anisotropy=aniso;t.flipY=F;if(srgb)t.colorSpace=THREE.SRGBColorSpace;return t}
// sun in-scatter + distance haze for every lit surface
THREE.ShaderChunk.fog_fragment=`#ifdef USE_FOG
 float fogFactor=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth-fogDensity*vFogDepth*.55);vec3 fgc=fogColor;
 #if defined(STANDARD) && NUM_DIR_LIGHTS>0
  {float sf=max(dot(normalize(-vViewPosition),directionalLights[0].direction),0.);fgc+=directionalLights[0].color*(pow(sf,6.)*.10+pow(sf,40.)*.10);}
 #endif
 gl_FragColor.rgb=mix(gl_FragColor.rgb,fgc,fogFactor);
#endif`;
const PX=n=>THREE.ShaderChunk[n].replace(/v(Map|NormalMap|RoughnessMap|AoMap|MetalnessMap)Uv/g,'pUv');
const COLF=`#ifdef USE_COLOR_ALPHA
  diffuseColor.rgb*=vColor.rgb;
 #elif defined(USE_COLOR)||defined(USE_INSTANCING_COLOR)
  diffuseColor.rgb*=vColor.rgb;
 #endif
`;
// baked light: path-traced sky visibility/bounce by day, all lamps and signs by night
const GI=(ex,lt)=>`${lt?'{':`#include <lights_fragment_maps>
 #if defined(RE_IndirectDiffuse)
 {`}vec3 wn=normalize((vec4(normal,0.)*viewMatrix).xyz);vec3 gN2=normalize(vWN);float un=.5+.5*gN2.y+(.5-.5*gN2.y)*.30;vec3 ra=vec3(1.),nb=vec3(0.);
 #ifdef USE_LIGHTMAP
  vec3 a=texture2D(lightMap,vLightMapUv).rgb;ra=a*a*1.25/un;vec3 b=texture2D(uLMB,vLightMapUv).rgb;nb=b*b*4.;
 #else
  vec2 pu=vec2(vWP.x/220.+.5,vWP.z/180.+.5);float inb=step(abs(pu.x-.5),.47)*step(abs(pu.y-.5),.46);vec3 b=texture2D(uPrB,pu).rgb;vec2 cu=vec2((vWP.x+768.)/2096.,vWP.z/1024.+.5)+gN2.xz*vec2(2.2/2096.,2.2/1024.);float hy=vWP.y;float isl=step(449.,vWP.z);vec2 cq=vec2(cu.x,cu.y*(1024./1666.));if(isl>.5){vec2 q=vWP.xz+gN2.xz*2.2;bool st=q.y<1072.&&abs(q.x-200.)<19.;cq=(st?vec2(q.x+630.,q.y-430.):vec2(clamp(q.x+200.,1.,800.),max(q.y-1050.,1.)))/vec2(2096.,1666.)+vec2(0.,1024./1666.);if(!st&&q.y<1051.)cq.x=.9;hy=st?(vWP.y<.4?40.:0.):max(0.,vWP.y-2.6)*(vWP.x>330.&&vWP.z>1380.?.25:1.);}vec3 cb=texture2D(uCB,cq).rgb;b=mix(cb,b,inb);nb=b*b*4.*(.42+.58*max(wn.y,0.))*mix(1.,.22,smoothstep(2.5,9.,hy));float cs=mix(texture2D(uCA,cu).r,1.,isl);cs=.30+.70*cs*cs;cs=mix(cs,1.,smoothstep(3.,22.,vWP.y));
  #ifdef USE_COLOR_ALPHA
   ra=vec3(vColor.a)*mix(cs,1.,inb);
  #else
   ${ex.noprobe?'':'vec3 a=texture2D(uPrA,pu).rgb;ra=mix(vec3(cs),clamp(a*a*1.25*1.08,0.,1.),inb*smoothstep(6.,2.,vWP.y));ra*=mix(.62,1.,smoothstep(.0,.9,vWP.y+wn.y*.5+.25));'}
  #endif
 #endif
 ra=clamp(pow(max(ra,0.),vec3(.72))*1.22,0.,1.35);float inH=step(-56.,vWP.x)*step(vWP.x,-20.)*step(-199.,vWP.z)*step(vWP.z,-184.)*step(vWP.y,6.5);float lit=max(max(uNight,inH*.40*(1.-uNight*.45)),.62*step(10.,vWP.x)*step(vWP.x,27.)*step(-24.6,vWP.z)*step(vWP.z,-13.9)*step(vWP.y,3.2))*uPower;
 ${lt?`
 float un2=wn.y*.5+.5;vec3 I=mix(uAmbG*1.25,uAmbS,un2*un2*.55+un2*.45)*ra*1.35+nb*lit*${ex.nk||'2.7'};
 #if NUM_DIR_LIGHTS>0
  float nl=max(dot(normal,directionalLights[0].direction),0.);
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS>0
   if(receiveShadow&&nl>0.)nl*=lsh(vDirectionalShadowCoord[0]);
  #endif
  I+=directionalLights[0].color*nl*.3183;
 #endif
 I+=carLight(vWP,wn);
 reflectedLight.indirectDiffuse+=diffuseColor.rgb*(1.-metalnessFactor)*I;
 if(roughnessFactor<.55||metalnessFactor>.1){vec3 V=normalize(vViewPosition);float f5=pow(1.-clamp(dot(V,normal),0.,1.),5.);vec3 F0=mix(vec3(.04),diffuseColor.rgb,metalnessFactor);vec3 rr=(vec4(reflect(-V,normal),0.)*viewMatrix).xyz;float gl=1.-smoothstep(.1,.55,roughnessFactor)*(1.-metalnessFactor);vec3 ev=textureLod(uCube,rr,roughnessFactor*7.).rgb;reflectedLight.indirectSpecular+=ev*(F0+(1.-F0)*f5*gl)*max(gl,metalnessFactor)*clamp(ra.g*1.3,.15,1.);}
 }`:`#if defined(USE_ENVMAP) && defined(STANDARD)
  iblIrradiance*=ra*1.12;{float u3=wn.y*.5+.5;iblIrradiance+=mix(uAmbG*1.25,uAmbS,u3*u3*.55+u3*.45)*ra*3.1416*.62*(1.-.55*uNight);}float so=dot(ra,vec3(.333));radiance*=clamp(mix(so*so,1.,${ex.spec||'.12'}),0.,1.);
 #endif
 irradiance+=carLight(vWP,wn)*PI+nb*PI*lit*${ex.nk||'2.7'};}
 #endif`}`;
// furnished rooms behind the glass: ray against the room box, looked up in a rendered atlas (4 columns, 512x408 cells)
export const ROOM=`uniform sampler2D tRm;
 vec3 roomAt(vec2 p0,vec3 dm,float id,vec3 rd,float ds,float fl){vec3 ro=vec3(p0*dm.xy,0.);rd=normalize(vec3(rd.xy,max(rd.z,.02)));vec3 t3=(vec3(rd.x>0.?dm.x:0.,rd.y>0.?dm.y:0.,dm.z)-ro)/(rd+vec3(1e-5)*vec3(rd.x>=0.?1.:-1.,rd.y>=0.?1.:-1.,1.));float t=min(t3.x,min(t3.y,t3.z));vec3 p=ro+rd*t;p/=dm;float s=.9/(.9+p.z);vec2 q=clamp((p.xy-.5)*s+.5,0.,1.);if(fl>.5)q.x=1.-q.x;vec2 a=vec2((mod(id,4.)*512.+5.+q.x*502.)/2048.,(floor(id/4.)*408.+5.+(1.-q.y)*398.)/2048.);return textureLod(tRm,a,clamp(log2(ds*.13),0.,4.)).rgb;}
 vec3 winRoom(vec3 wp,vec3 n,float seed,float off,out float on){vec3 T=normalize(cross(vec3(0.,1.,0.),n));vec3 V=wp-cameraPosition;float ds=length(V);V/=ds;vec2 g=vec2(dot(wp,T)/3.7+seed*7.,(wp.y-.2)/2.93);vec2 c=floor(g);float h=fract(sin(dot(c,vec2(12.9898,78.233))+seed*31.)*43758.5453),h2=fract(h*57.31);float id=off>.5?17.+floor(h2*2.99):12.+floor(h2*4.99);on=step(h,off>.5?.55:.62);return roomAt(fract(g),off>.5?vec3(5.6,2.7,6.):vec3(3.9,2.5,4.2),id,vec3(dot(V,T),V.y,-dot(V,n)),ds,step(.5,fract(h*13.7)));}
`;
const LSH=`
 #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS>0
 float lsh(vec4 c){vec3 p=c.xyz/c.w;p.z+=directionalLightShadows[0].shadowBias;if(p.x<0.||p.y<0.||p.x>1.||p.y>1.||p.z>1.)return 1.;vec2 ts=directionalLightShadows[0].shadowMapSize,q=p.xy*ts-.5,f=fract(q),o=1./ts;q=(floor(q)+.5)*o;vec4 d=vec4(unpackRGBAToDepth(texture2D(directionalShadowMap[0],q)),unpackRGBAToDepth(texture2D(directionalShadowMap[0],q+vec2(o.x,0.))),unpackRGBAToDepth(texture2D(directionalShadowMap[0],q+vec2(0.,o.y))),unpackRGBAToDepth(texture2D(directionalShadowMap[0],q+o)));d=step(vec4(p.z),d);vec2 m=mix(d.xz,d.yw,f.x);vec2 e=smoothstep(.5,.42,abs(p.xy-.5));return mix(1.,mix(m.x,m.y,f.y),e.x*e.y);}
 #endif
`;
// low quality: throw the physical light loop away, keep baked light + sun + one reflection fetch
export function lite(s,glass){let f=s.fragmentShader;const cut=n=>f=f.replace(`#include <${n}>`,'');for(const n of['lights_physical_fragment','lights_fragment_begin','lights_fragment_end','aomap_fragment','clearcoat_normal_fragment_maps'])cut(n);if(glass){cut('normal_fragment_maps');f=f.replace('#include <lights_fragment_maps>','{vec3 V=normalize(vViewPosition);vec3 rr=(vec4(reflect(-V,normal),0.)*viewMatrix).xyz;reflectedLight.indirectSpecular=textureCube(uCube,rr).rgb*(.05+.95*pow(1.-abs(dot(V,normal)),5.));}').replace('#include <common>','#include <common>\nuniform samplerCube uCube;');s.uniforms.uCube=G.uCube}
 f=f.replace(/#ifdef USE_SHEEN\s[^]*?#endif/g,m=>m.includes('outgoingLight')?'':m).replace(/#ifdef USE_CLEARCOAT\s[^]*?#endif/g,m=>m.includes('outgoingLight')?'':m);s.fragmentShader=f}
export const isLite=()=>Q.shade=='lite';
// kind: 'ground' | 'wall' | 'prop'
// Vehicle lamps, worked out per pixel for every surface they reach: a dipped beam with its flat cut-off (raised toward the kerb), two lamps side by side,
// a wide weak spill close to the car, and the shadow of the car in front. Main beam lifts the hot spot. Tail lamps spread red light backwards.
export const BEAM=`float beamP(float ax,float ay,float hi){float k=clamp(-ax-.015,0.,.16)*.27,lo=-.012+k*(1.-hi);float cut=1.-smoothstep(lo-.030,lo+.006,ay);
  float hot=exp(-ax*ax*30.)*exp(-pow((ay+.035)/.045,2.)),mid=exp(-ax*ax*5.2)*exp(-pow((ay+.09)/.13,2.)),wide=exp(-ax*ax*1.5)*smoothstep(-1.15,-.12,ay);
  float low=(hot*1.0+mid*.52+wide*.27)*cut;float up=exp(-ax*ax*13.)*exp(-pow((ay-.012)/.10,2.))*1.9+exp(-ax*ax*3.5)*exp(-pow((ay-.05)/.20,2.))*.32;return low+up*hi;}
 float beamAt(vec3 q,float hw,float hi){float a=0.;for(int s=0;s<2;s++){float x=q.x+(s==0?hw:-hw);a+=beamP(x/q.z,q.y/q.z,hi);}return a*.5;}`;
const CARL=n=>`uniform vec4 uHA[8],uHB[8],uHC[8];${BEAM}
 vec3 carLight(vec3 wp,vec3 n){vec3 L=vec3(0.);for(int i=0;i<${n};i++){vec4 A=uHA[i];if(A.w<=0.)break;vec3 v=wp-A.xyz;float d2=dot(v,v);if(d2>8100.)continue;vec4 B=uHB[i],C=uHC[i];vec3 f=B.xyz,r=normalize(vec3(-f.z,0.,f.x));vec3 u=cross(r,f);vec3 q=vec3(dot(v,r),dot(v,u),dot(v,f));if(q.z<.04)continue;float d=sqrt(d2),nl=max(0.,-dot(n,v)/d);
  if(B.w<0.){float hw=-B.w;vec2 e=vec2(q.x-hw,q.x+hw);vec2 g=1./(e*e+q.y*q.y+q.z*q.z+.22);L+=vec3(1.,.035,.018)*A.w*(g.x+g.y)*(.18+.82*nl)*smoothstep(0.,.55,q.z)*(q.z/d)*smoothstep(11.,3.,d);continue;}
  float hw=floor(B.w)*.01,hi=fract(B.w)*2.;float e=beamAt(q,hw,hi);
  e*=(.30+.42*min(1.,nl*2.4))*smoothstep(0.,.02,nl+.012)/(1.+d*d*mix(.0105,.0072,min(1.,hi)))*smoothstep(90.,45.,d);
  if(C.x>0.&&q.z>C.x){float k=C.x/q.z;float px=q.x*k-C.y,py=A.y+(wp.y-A.y)*k;float sh=smoothstep(C.z+.22,C.z-.12,abs(px))*smoothstep(C.w+.12,C.w-.10,py)*smoothstep(.0,1.2,q.z-C.x);e*=1.-.93*sh;}
  L+=mix(vec3(1.,.965,.89),vec3(.93,.975,1.),hi>-1.?.35:0.)*e*A.w;}return L;}`;
export function patch(m,kind,extra={}){
 m.onBeforeCompile=s=>{const lt=isLite();if(lt)lite(s);
  Object.assign(s.uniforms,G,extra.uniforms||{});
  s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
   varying vec3 vWP;varying vec3 vWN;uniform float uTime,uWind,uQuake;${extra.vhead||''}`)
  .replace('#include <begin_vertex>',`#include <begin_vertex>
   ${extra.vert||''}`)
  .replace('#include <project_vertex>',`#include <project_vertex>
   {vec4 w4=vec4(transformed,1.);vec3 n3=objectNormal;
   #ifdef USE_INSTANCING
    w4=instanceMatrix*w4;n3=mat3(instanceMatrix)*n3;
   #endif
   vWP=(modelMatrix*w4).xyz;vWN=normalize(mat3(modelMatrix)*n3);}`);
  s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
   varying vec3 vWP;varying vec3 vWN;uniform samplerCube uCube;uniform vec3 uAmbS,uAmbG;uniform float uTime,uWet,uRain,uNight,uPower,uReflOn;uniform sampler2D uNoise,uRefl,uPrA,uPrB,uLMB,uCA,uCB;uniform vec2 uRes;uniform mat4 uRM;float gPud=0.,gWet=0.;${CARL(lt?4:8)}
   vec3 rip(vec2 p,float t){vec3 r=vec3(0.);for(int i=0;i<3;i++){vec2 q=p*(1.6+float(i)*.7)+float(i)*vec2(3.7,1.9);vec2 c=floor(q),f=fract(q)-.5;vec4 h=fract(sin(vec4(dot(c,vec2(127.1,311.7)),dot(c,vec2(269.5,183.3)),dot(c,vec2(419.2,371.9)),dot(c,vec2(77.7,45.3))))*43758.5453);float a=fract(t*1.1+h.z);vec2 d=f-(h.xy-.5)*.5;float l=length(d);float w=sin((l-a*.42)*60.)*smoothstep(.09,.0,abs(l-a*.42))*(1.-a)*step(.35,h.w);r.xy+=d/(l+1e-3)*w;}return r;}${extra.fhead||''}`).replace('#include <shadowmap_pars_fragment>','#include <shadowmap_pars_fragment>'+(lt?LSH:''))
  .replace('#include <color_fragment>',`${(extra.color||(kind=='wall'?'diffuseColor.rgb*=pow(vColor.rgb,vec3(1.6))*.86;':'#include <color_fragment>')).replace('#include <color_fragment>',COLF)}
   {vec3 nz=texture2D(uNoise,vWP.xz*.021+vWP.y*.013).rgb;vec3 nf=${lt?'nz.grb':'texture2D(uNoise,(abs(vWN.y)>.6?vWP.xz:vec2(vWP.x+vWP.z,vWP.y))*.17).rgb'};
   ${kind=='ground'?`diffuseColor.rgb*=.80+.42*nz.r*(.6+.8*nf.g);`:''}
   ${kind=='wall'?`diffuseColor.rgb*=.86+.24*nz.g;float gr=smoothstep(1.1,.0,vWP.y-nf.r*.7)*(1.-abs(vWN.y));diffuseColor.rgb*=mix(vec3(1.),vec3(.62,.60,.54),gr*.65);${lt?'':'float st=smoothstep(.62,.9,texture2D(uNoise,vec2((vWP.x+vWP.z)*.9,vWP.y*.03)).g);diffuseColor.rgb*=1.-.16*st*(1.-abs(vWN.y));'}`:''}
   gWet=uWet*smoothstep(-.1,.65,vWN.y+.18*nf.r)*${kind=='ground'?'1.':kind=='wall'?'.8':'.7'};
   ${extra.indoor?'gWet=0.;':''}
   ${kind=='ground'?`float pn=nz.r*.55+nf.r*.33+nz.b*.12;gPud=smoothstep(.60-.13*uWet,.70-.13*uWet,pn)*smoothstep(.35,.9,uWet)*smoothstep(.95,.99,vWN.y);`:''}
   diffuseColor.rgb*=1.-.48*gWet*${extra.dark||'1.'};diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.55,gPud);}`)
  .replace('#include <roughnessmap_fragment>',`${lt?'float roughnessFactor=max(roughness,.0);':'#include <roughnessmap_fragment>'}
   roughnessFactor=mix(roughnessFactor,min(roughnessFactor,.32),gWet);roughnessFactor=mix(roughnessFactor,.03,gPud);`)
  .replace('#include <normal_fragment_maps>',`vec3 gN=normal;
   ${lt?'':'#include <normal_fragment_maps>'}
   normal=normalize(mix(normal,gN,max(gPud*.97,gWet*.3)));
   ${kind=='ground'&&!lt?`vec3 rp=vec3(0.);if(uRain>.02&&length(vViewPosition)<26.){rp=rip(vWP.xz*2.2,uTime)*uRain*(.25+.75*gPud);normal=normalize(normal+(viewMatrix*vec4(rp.x,0.,rp.y,0.)).xyz*.55);}`:''}`)
  .replace('#include <lights_fragment_begin>',LFB).replace('#include <opaque_fragment>',`${kind=='ground'&&!lt?`if(uReflOn>.5&&gWet>.02&&vWP.y<1.2){vec4 s4=uRM*vec4(vWP,1.);vec2 su=s4.xy/s4.w;vec3 wn=(vec4(normal,0.)*viewMatrix).xyz;vec3 V=normalize(vViewPosition);float F=.03+.97*pow(1.-clamp(dot(V,normal),0.,1.),5.);
     su+=wn.xz*vec2(.055,.10)*mix(1.4,.45,gPud);vec3 rf=textureLod(uRefl,su,mix(4.2,.6,gPud)).rgb;vec3 wo=outgoingLight-totalSpecular*.0;float k=clamp(F*mix(.75,1.25,gPud),0.,1.)*gWet;outgoingLight=mix(outgoingLight,rf,k*.92)+rf*gWet*.035;}`:''}
   ${extra.out||''}
   #include <opaque_fragment>
   #ifdef OPAQUE
   {float nv=clamp(dot(normalize(vViewPosition),normal),0.,1.);float sF=mix(.045+.955*pow(1.-nv,5.),dot(diffuseColor.rgb,vec3(.333)),metalnessFactor);gl_FragColor.a=1.-clamp(sF*(1.-smoothstep(.06,.26,roughnessFactor)),0.,.96);}
   #endif`)
  .replace('#include <lights_fragment_maps>',GI(extra,lt));
  if(extra.pom&&Q.shade=='full')s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`vec2 pUv=vMapUv;{vec3 vr=vWP-cameraPosition;float dl=length(vr);float fd=smoothstep(14.,7.,dl)*step(.9,vWN.y);if(fd>.01){vec2 gx=dFdx(vMapUv),gy=dFdy(vMapUv);vec2 st=vr.xz/max(-vr.y,.12*dl)*float(${extra.pom[1]})/float(${extra.pom[0]})*fd;const int N=16;float dp=0.,ph=0.,pd=0.;vec2 q=pUv;for(int i=0;i<N;i++){float h=1.-textureGrad(roughnessMap,q,gx,gy).b;if(h<=dp){float a=h-dp,b=ph-pd;float t=clamp(b/(b-a+1e-5),0.,1.);q-=st*(1.-t)/float(N);break;}ph=h;pd=dp;dp+=1./float(N);q+=st/float(N);}pUv=q;}}
   ${PX('map_fragment')}`).replace(/#include <(roughnessmap_fragment|normal_fragment_maps|aomap_fragment)>/g,(_,n)=>PX(n));
 };
 m.customProgramCacheKey=()=>Q.shade+kind+(extra.key||'')+(extra.pom||'');return m;
}
export const M={};
G.uFp={value:0};M.cglass=new THREE.MeshPhysicalMaterial({color:0x0b1012,roughness:.02,metalness:0,transparent:true,depthWrite:false,envMapIntensity:1.5,side:THREE.DoubleSide});M.cglass.customProgramCacheKey=()=>'cgl'+isLite();M.cglass.onBeforeCompile=s=>{if(isLite())lite(s,1);s.uniforms.uFp=G.uFp;s.fragmentShader='uniform float uFp;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`float fz=pow(1.-abs(dot(normalize(vViewPosition),normal)),4.);diffuseColor.a=clamp(.42+.55*fz+dot(totalSpecular,vec3(.33))*.6,0.,.97);if(uFp>.5&&dot(vViewPosition,vViewPosition)<9.){outgoingLight*=.22;diffuseColor.a=.05+.12*fz;}
#include <opaque_fragment>`)};
export function buildMats(){
 G.uNoise.value=tex('noise');G.tRm.value=tex('rooms',true,false);G.tRm.value.minFilter=THREE.LinearMipmapLinearFilter;G.uPrA.value=tex('pr_sky',false,false);G.uPrB.value=tex('pr_night',false,false);G.uCA.value=tex('ct_sky',false,false);G.uCB.value=tex('ct_night',false,false);G.uLMB.value=tex('lm_night',false,false);const lmA=tex('lm_sky',false,false);for(const t of[lmA,G.uLMB.value]){t.channel=1;t.anisotropy=2}
 const pbr=(n,kind,o={},ex={})=>{const r=tex((o.t||n)+'_r');const m=new THREE.MeshStandardMaterial({map:tex((o.t||n)+'_d',true),normalMap:tex((o.t||n)+'_n'),roughnessMap:r,aoMap:r,aoMapIntensity:.9,metalnessMap:o.metal?r:null,metalness:o.metal?1:0,vertexColors:true,roughness:o.rough||1,normalScale:new THREE.Vector2(o.ns||1,-(o.ns||1)),side:o.side||THREE.FrontSide,color:o.c||0xffffff});if(o.g)m.color.multiplyScalar(o.g);m.name=n;M[n]=patch(m,kind,ex);return m};
 pbr('asphalt','ground',{ns:1.1,c:0xfff4e6,g:1.45},{pom:[3.2,.012]});pbr('alley','ground',{ns:1.1},{pom:[3.0,.008]});pbr('pave','ground',{},{pom:[1.6,.017]});pbr('slab','ground');pbr('conc2','ground');pbr('gravel','ground',{},{pom:[2.2,.022]});pbr('ballast','ground',{c:0xd8c3ae},{pom:[1.8,.055]});pbr('grass','ground',{},{key:'g',dark:'.4'});
 for(const n of['conc','cb','kawara','siding','slate','tileA','tileB','plaster','sheet','shutter','granite'])pbr(n,'wall',{rough:n=='tileA'||n=='tileB'?.62:1});
 M.slate.side=THREE.DoubleSide;pbr('floor','prop',{t:'granite',rough:.5,c:0xffffff},{indoor:1,key:'in',out:'outgoingLight+=diffuseColor.rgb*.2*max(uPower,.1);'});pbr('wood','prop');pbr('bark','prop',{});
 const vc=(n,r,mt,o={},ex={})=>{const m=new THREE.MeshStandardMaterial({vertexColors:true,roughness:r,metalness:mt,...o});m.name=n;M[n]=patch(m,'prop',ex);return m};
 vc('inw',.9,0,{},{key:'iw',indoor:1,out:'outgoingLight+=diffuseColor.rgb*mix(.20,.10,uNight)*max(uPower,.12);'});const DC='diffuseColor.rgb*=pow(max(vColor.rgb,vec3(0.)),vec3(1.45))*.92;';vc('metal',.42,.35,{},{key:'mt',color:DC});vc('carint',.8,0);vc('chrome',.12,1,{color:0xd8dadc});M.trainlamp=new THREE.MeshBasicMaterial({color:0xffffff});M.trainlamp.color.setScalar(2.2);vc('plastic',.48,0,{},{key:'mt',color:DC});vc('ceram',.18,0);vc('cloth',.95,0);vc('frost',.35,0);vc('wood2',.55,0);vc('rail',.22,.9,{},{});vc('tire',.88,0);vc('crow',.5,0);vc('water',.04,0);vc('mirror',.03,1,{color:0xffffff,envMapIntensity:1.2});vc('umbcloth',.8,0,{side:THREE.DoubleSide});
 M.umbclear=new THREE.MeshPhysicalMaterial({color:0xeaf4f6,transparent:true,opacity:.28,roughness:.12,side:THREE.DoubleSide,depthWrite:false});
 M.wheelwell=new THREE.MeshStandardMaterial({color:0x08080a,roughness:1});M.paintc=vc('paintc',.3,.2);
 // painted road markings, worn by noise
 M.paint=patch(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.72,transparent:true,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,depthWrite:false}),'ground',{key:'pt',out:`{float w=texture2D(uNoise,vWP.xz*.55).b*.6+texture2D(uNoise,vWP.xz*.13).g*.5;diffuseColor.a*=smoothstep(.22,.42,w)*.93;}`});
 const dc=tex('decals',true,false);M.decal=patch(new THREE.MeshStandardMaterial({map:dc,transparent:true,roughness:.7,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}),'prop',{key:'dc'});
 const sg=tex('signs',true,false);
 M.sign=patch(new THREE.MeshStandardMaterial({map:sg,roughness:.55}),'prop',{key:'sg'});
 const lit=(day,night,key,o={})=>patch(new THREE.MeshStandardMaterial({map:sg,emissive:0xffffff,emissiveMap:sg,roughness:.35,...o}),'prop',{key,out:`outgoingLight+=diffuseColor.rgb*mix(float(${day}),float(${night}),uNight)*uPower;`,indoor:1});
 M.signlit=lit('.12','1.35','sl',{emissive:0});M.vend=lit('.22','1.25','ve',{emissive:0,roughness:.12});M.interior=lit('.42','.62','it',{emissive:0,vertexColors:true,roughness:.7});M.interior2=lit('.40','.60','i2',{emissive:0,vertexColors:true,roughness:.7});M.signlit2=patch(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.35}),'prop',{key:'s2',out:'outgoingLight+=diffuseColor.rgb*mix(.12,1.1,uNight)*uPower;'});
 const lamp=(c,d,n,key)=>patch(new THREE.MeshStandardMaterial({color:c,roughness:.4}),'prop',{key,indoor:1,out:`outgoingLight+=diffuseColor.rgb*mix(float(${d}),float(${n}),uNight)*uPower;`});
 M.lampw=lamp(0xf2f6ff,'.55','5.','lw');M.lampy=lamp(0xffd19a,'.35','2.6','ly');M.lantern=patch(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.8}),'prop',{key:'ln',out:'outgoingLight+=diffuseColor.rgb*vec3(1.,.55,.4)*mix(.1,3.2,uNight)*uPower;'});
 // windows: curtain/room atlas behind glossy glass, lit by per-window seed at night
 const wt=tex('win',true,false);
 M.win=patch(new THREE.MeshStandardMaterial({map:wt,vertexColors:true,roughness:.045,metalness:0,envMapIntensity:1.35}),'prop',{key:'wn',indoor:1,spec:'.55',color:`vec3 seed=vColor.rgb;vec3 room=diffuseColor.rgb;diffuseColor.rgb*=.30;float ron=1.;vec3 rmc=winRoom(vWP,normalize(vWN),fract(seed.r*3.7),0.,ron);float isR=step(fract(seed.g*11.3),.42)*step(abs(vWN.y),.3);if(isR>.5){room=rmc;diffuseColor.rgb=vec3(.012);}
  vec2 wq=(fract(vMapUv*vec2(4.,2.))-vec2(.04,.02))/vec2(.92,.96),wp=fwidth(wq)*vec2(1.9,1.5);float wex=min(wq.x,1.-wq.x)*1.9,wey=min(wq.y,1.-wq.y)*1.5,wmd=abs(wq.x-.5)*1.9,wqq=max(wp.x,wp.y)*.7+.001,wm0=min(min(wex,wey),wmd+.018);float wfr=1.-smoothstep(.046-wqq,.046+wqq,wm0),wgs=smoothstep(.0,.20,wq.y*1.5-.04)*smoothstep(.0,.10,wex-.04);diffuseColor.rgb*=mix(.45,1.,wgs);
  float wbh=fract(sin(dot(floor(vWP.xz/46.),vec2(12.98,78.23)))*4375.5);vec3 wfc=wbh<.5?vec3(.42,.43,.44):wbh<.75?vec3(.055,.048,.042):vec3(.60,.60,.58);wfc*=.74+.26*smoothstep(.0,.03,min(wex,wey))+.18*step(.97,wq.y);float wgk=1.-smoothstep(.0,.010+wqq,abs(wm0-.046));diffuseColor.rgb=mix(diffuseColor.rgb,wfc,wfr)*(1.-.55*wgk*step(wqq,.03));`,fhead:ROOM,out:`{room*=(1.-wfr)*mix(.55,1.,wgs);rmc*=1.-wfr;float on=step(seed.r,.62*smoothstep(.25,.8,uNight)*uPower);if(isR>.5)outgoingLight+=rmc*mix(.085,0.,smoothstep(.1,.5,uNight));vec3 wc=mix(vec3(1.,.74,.44),vec3(.86,.94,1.),step(.68,seed.g));float fl=seed.b>.94?.75+.25*sin(uTime*9.)*sin(uTime*3.7):1.;outgoingLight+=room*wc*on*(.55+.75*seed.b)*fl;}`});
 M.far=patch(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.8}),'prop',{key:'fr',indoor:1,noprobe:1,color:`#include <color_fragment>
  diffuseColor.rgb=pow(diffuseColor.rgb,vec3(1.7))*.95;float fx=abs(vWN.x)>.5?vWP.z:vWP.x;float bs=floor(vColor.r*37.);float mw=2.6+mod(bs,3.)*.7;vec2 fq=vec2(fx/mw,vWP.y/3.05);vec2 fi=floor(fq),ff=fract(fq);float sd=step(abs(vWN.y),.5);float wh=fract(sin(dot(fi,vec2(12.98,78.23)))*43758.54);
  float bal=mod(bs,2.);float slab=step(ff.y,.36)*bal*sd;float wm=step(.10,ff.x)*step(ff.x,.90)*step(.38,ff.y)*step(ff.y,.86)*sd;float mull=step(abs(ff.x-.5),.02);
  vec3 wc=mix(vec3(.045,.055,.065),vec3(.30,.29,.26),step(.55,wh)*(.35+.65*fract(wh*7.)));wc=mix(wc,vec3(.35),mull);
  diffuseColor.rgb=mix(diffuseColor.rgb*mix(1.,.55,(1.-slab)*bal*sd*smoothstep(1.,.45,ff.y)),wc,wm);diffuseColor.rgb*=1.-.12*step(.955,ff.y)*sd;diffuseColor.rgb*=.8+.35*nzF(vWP.xz*.01+vWP.y*.004);`,fhead:`float nzF(vec2 p){return texture2D(uNoise,p).r;}`,out:`outgoingLight+=wm*step(wh,.42*uNight*uPower)*mix(vec3(1.,.72,.42),vec3(.8,.9,1.),step(.6,fract(wh*17.)))*.55;`});
 M.glassT=new THREE.MeshStandardMaterial({color:0x9fb4b4,transparent:true,opacity:.16,roughness:.02,metalness:0,envMapIntensity:2.2,depthWrite:false,side:THREE.DoubleSide});
 M.glassT.customProgramCacheKey=()=>'gt'+isLite();M.glassT.onBeforeCompile=s=>{if(isLite())lite(s,1);s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`float fz=pow(1.-abs(dot(normalize(vViewPosition),normal)),4.);diffuseColor.a=clamp(.10+.75*fz+dot(totalSpecular,vec3(.33))*.35,0.,.95);
  #include <opaque_fragment>`)};
 // wires sag weight in color.r
 M.wire=new THREE.MeshStandardMaterial({color:0x0c0d0e,roughness:.7,vertexColors:true});
 M.wire.onBeforeCompile=s=>{Object.assign(s.uniforms,G);s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nuniform float uTime,uWind,uQuake;').replace('#include <color_vertex>','vColor.rgb=vec3(1.);').replace('#include <begin_vertex>',`#include <begin_vertex>
  float sg=color.r;float ph=position.x*.11+position.z*.13+position.y;transformed.x+=sg*(uWind*.07*sin(uTime*1.3+ph)+uQuake*.45*sin(uTime*5.+ph));transformed.z+=sg*(uWind*.09*sin(uTime*1.1+ph*1.3)+uQuake*.5*sin(uTime*4.4+ph));`)};
 const lf=tex('leaf',true,false);
 const wv=`{float ww=.018+.05*uWind;vec3 ip=vec3(0.);
  #ifdef USE_INSTANCING
   ip=instanceMatrix[3].xyz;
  #endif
  float h=max(transformed.y-.3,0.);float ph=ip.x*.7+ip.z*.9;transformed.x+=ww*h*.25*sin(uTime*1.4+ph)+ww*sin(uTime*(3.+uWind*2.)+position.x*5.+position.y*3.+ph);transformed.z+=ww*h*.2*cos(uTime*1.2+ph)+ww*cos(uTime*3.4+position.z*5.+ph);transformed.y+=ww*.6*sin(uTime*4.1+position.x*4.+ph);transformed.x+=uQuake*.06*h*sin(uTime*11.);}`;
 M.leaf=patch(new THREE.MeshStandardMaterial({map:lf,normalMap:tex('leaf_n',false,false),normalScale:new THREE.Vector2(.8,-.8),vertexColors:true,alphaTest:.45,alphaToCoverage:true,side:THREE.DoubleSide,roughness:.6,color:0xffffff}),'prop',{key:'lf',color:`#include <color_fragment>
 {float lg=dot(diffuseColor.rgb,vec3(.3,.6,.1));diffuseColor.rgb=mix(vec3(lg),diffuseColor.rgb,1.2)*vec3(1.12,1.12,.72);}`,vert:wv,dark:'.4',noprobe:1,spec:'.05'});
 M.leaf.shadowSide=THREE.DoubleSide;
 const ob=M.leaf.onBeforeCompile;M.leaf.onBeforeCompile=s=>{ob(s);s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
   normal=normalize(vNormal);nonPerturbedNormal=normal;`).replace('#include <map_fragment>','vec4 sampledDiffuseColor=texture2D(map,vMapUv,-.4);diffuseColor.rgb*=sampledDiffuseColor.rgb;diffuseColor.a=texture2D(map,vMapUv,-1.6).a;').replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
   #if NUM_DIR_LIGHTS>0
    reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.15,1.2,.42)*directionalLights[0].color*.10*pow(vColor.r,2.);
   #endif`)};
 M.leafDepth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:lf,alphaTest:.42,side:THREE.DoubleSide});
 M.leafDepth.onBeforeCompile=s=>{Object.assign(s.uniforms,G);s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nuniform float uTime,uWind,uQuake;').replace('#include <begin_vertex>','#include <begin_vertex>\n'+wv)};
 for(const n of LMN)if(M[n]){M[n].lightMap=lmA;M[n].lightMapIntensity=0}
 M.__clone=n=>{const s=M[n],c=s.clone();c.lightMap=null;c.onBeforeCompile=s.onBeforeCompile;c.customProgramCacheKey=s.customProgramCacheKey;c.name=n;return c};
 return M;
}
const LMN='asphalt alley pave slab conc conc2 cb kawara siding slate tileA tileB plaster sheet shutter granite gravel ballast grass inw floor win wood interior'.split(' ');
// individual signal lens
export function lens(name){const c=name=='L_x_a'||name=='L_x_b'?0xff1408:name.endsWith('_g')?0x18e6b4:name.endsWith('_y')?0xffb000:0xff2412;const m=new THREE.MeshStandardMaterial({color:new THREE.Color(c).multiplyScalar(.12),emissive:c,emissiveIntensity:0,roughness:.3});m.userData.on=v=>{m.emissiveIntensity=v?3.2:0};return m}
const carTex={};
export const preCar=n=>carTex[n]||(carTex[n]={c:tex(`car_${n}_c`,true,false),m:tex(`car_${n}_m`,false,false),l:tex(`car_${n}_l`,false,false)});
const cmc={};export function carMat(name){if(cmc[name])return cmc[name];
 const T=preCar(name);const u={tM:{value:T.m},tL:{value:T.l}},tr=name.startsWith('train'),big=tr||name=='bus';
 const m=new THREE.MeshPhysicalMaterial({side:THREE.DoubleSide,map:T.c,roughness:.4,metalness:0,clearcoat:tr?0:.9,clearcoatRoughness:.04});
 patch(m,'prop',{key:'car'+(big?1:0)+(tr?1:0),uniforms:u,indoor:1,vhead:'attribute vec3 iPaint;attribute vec4 iLt;varying vec3 vP;varying vec4 vLt;',vert:'vP=iPaint;vLt=iLt;',fhead:'varying vec3 vP;varying vec4 vLt;uniform sampler2D tM,tL;vec3 cM,cL;',color:`#include <color_fragment>
  cM=texture2D(tM,vMapUv).rgb;cL=texture2D(tL,vMapUv).rgb;if(cM.r<.12&&cM.g<.075&&cM.b<.12)discard;diffuseColor.rgb*=mix(vec3(1.),vP,cM.r);if(!gl_FrontFacing){diffuseColor.rgb=vec3(${big?'.42':'.04'});cM=vec3(0.,.9,0.);cL=vec3(0.);}{float dz=smoothstep(.75,.15,vWP.y)*texture2D(uNoise,vWP.xy*.4).g;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.15,.13),dz*.18);}`,out:`outgoingLight+=cL.r*vec3(1.,.95,.86)*vLt.x*5.+cL.g*vec3(1.,.03,.02)*vLt.y+cL.b*(${tr?'vec3(1.,.95,.85)':'vec3(1.,.42,.03)'})*vLt.z;`});
 const o=m.onBeforeCompile;m.onBeforeCompile=s=>{o(s);s.fragmentShader=s.fragmentShader.replace('float roughnessFactor=max(roughness,.0);','float roughnessFactor=cM.g;').replace('#include <roughnessmap_fragment>','float roughnessFactor=cM.g;').replace('#include <metalnessmap_fragment>','float metalnessFactor=cM.b;')};return cmc[name]=m}

const cg={};export function carGlass(name){if(cg[name])return cg[name];const T=preCar(name);const m=cg[name]=new THREE.MeshPhysicalMaterial({color:0x0b1112,roughness:.02,metalness:0,transparent:true,depthWrite:false,envMapIntensity:1.5});m.onBeforeCompile=s=>{if(isLite())lite(s,1);s.uniforms.tM={value:T.m};s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vU;').replace('#include <begin_vertex>','#include <begin_vertex>\nvU=uv;');s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vU;uniform sampler2D tM;').replace('#include <map_fragment>','{vec3 c=texture2D(tM,vU).rgb;if(!(c.r<.12&&c.g<.075&&c.b<.12))discard;}').replace('#include <opaque_fragment>',`float fz=pow(1.-abs(dot(normalize(vViewPosition),normal)),4.);diffuseColor.a=clamp(${name.startsWith('train')||name=='bus'?'.22':'.44'}+.55*fz+dot(totalSpecular,vec3(.33))*.6,0.,.97);
#include <opaque_fragment>`)};m.customProgramCacheKey=()=>'cg'+isLite()+(name.startsWith('train')||name=='bus');return m}
