import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const roomAsset = new URL('./assets/consultation-room.glb', import.meta.url).href;
import { detailTexture } from './clinicDetailTextures';
import { makeSeatedPatient } from './seatedPatient';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clinicSurface } from './clinicSurfaces';
import { clinicRooms, type RoomId } from './roomCatalog';

type Destination = typeof clinicRooms[number];
const stations: { id: RoomId; x: number; z: number }[] = [
  {id:'consult',x:-4.9,z:3.1}, {id:'exam',x:4.9,z:3.1},
  {id:'lab',x:-4.9,z:-3.1}, {id:'plan',x:4.9,z:-3.1},
];

export default function WalkableClinic({ patient, onTask, onBack, onChart, toolOpen, progress, children }: {
  patient: string;
  onTask: (room: RoomId) => void;
  onBack: () => void;
  onChart: () => void;
  toolOpen: boolean;
  progress: {interview:boolean; exam:boolean; tests:boolean; plan:boolean};
  children: ReactNode;
}) {
  const viewport=useRef<HTMLDivElement>(null);
  const shell=useRef<HTMLElement>(null);
  const playerMarker=useRef<HTMLSpanElement>(null);
  const [fullScreen, setFullScreen]=useState(false);
  const [expanded, setExpanded]=useState(false);
  const keys=useRef(new Set<string>());
  const activate=useRef(onTask);
  const nearby=useRef<Destination | undefined>(undefined);
  const [target,setTarget]=useState<Destination>();
  const [location, setLocation] = useState<RoomId | 'corridor'>('corridor');
  const [failed,setFailed]=useState(false);
  const focusGame = () => viewport.current?.querySelector('canvas')?.focus({preventScroll:true});

  async function toggleFullscreen() {
    if (expanded) { setExpanded(false); return; }
    if (document.fullscreenElement === shell.current) {
      await document.exitFullscreen();
      return;
    }
    try {
      if (!shell.current?.requestFullscreen) throw new Error('Fullscreen unavailable');
      await shell.current.requestFullscreen();
    } catch {
      setExpanded(true);
    }
    focusGame();
  }

  activate.current=room => onTask(room);
  const returnToFloor = () => {
    onBack();
    focusGame();
  };
  const wasToolOpen = useRef(toolOpen);
  useEffect(() => {
    if (toolOpen && !wasToolOpen.current) keys.current.clear();
    wasToolOpen.current = toolOpen;
  }, [toolOpen]);

  useEffect(() => {
    const sync = () => setFullScreen(document.fullscreenElement === shell.current);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onEscape);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', onEscape);
    };
  }, [expanded]);

  useEffect(() => {
    const host=viewport.current;
    if(!host || failed) return;
    let renderer: T.WebGLRenderer;
    try { renderer=new T.WebGLRenderer({antialias:true}); }
    catch { setFailed(true); return; }
    const canvas=renderer.domElement;
    canvas.tabIndex=0;
    canvas.setAttribute('aria-label','Walkable clinic. Use W A S D to move, arrow keys to look, and E to interact.');
    host.append(canvas);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5));
    const scene=new T.Scene();
    scene.background=new T.Color(0xe3ebe6);
    const camera=new T.PerspectiveCamera(64,1,.07,55);
    camera.rotation.order='YXZ';
    camera.position.set(0,1.62,7);
    scene.add(new T.HemisphereLight(0xf3f8ff,0xb4a494,1.55));
    const light=new T.DirectionalLight(0xfff1d8,2.1);
    light.position.set(4, 7, 4);
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    Object.assign(light.shadow.camera, {left:-10,right:10,bottom:-10,top:10,far:23});
    light.shadow.normalBias = .035;
    light.shadow.bias = -.0002;
    scene.add(light);
    const walls: {x:number;z:number;w:number;d:number}[]=[];
    const textures: T.Texture[]=[];
    const palette=[0xc9d6c9,0xc8d9dd,0xcad3df,0xded0bb];
    const white=0xf5f0e7, dark=0x36515a, wood=0xb98d63;
    const shape=(geo:T.BufferGeometry,x:number,y:number,z:number,c:number) => {
      const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({color:c,roughness:.83}));
      mesh.position.set(x,y,z);
      mesh.receiveShadow=true;
      scene.add(mesh);return mesh;
    };
    const detailMaps = {
      oak:detailTexture('oak'), fabric:detailTexture('fabric'),
      monitor:detailTexture('monitor'), document:detailTexture('document'),
    };
    textures.push(...Object.values(detailMaps));
    const applySurface = (mesh: T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>, map: keyof typeof detailMaps) => {
      mesh.material.color.setHex(0xffffff);
      mesh.material.map=detailMaps[map];
      if(map==='monitor'){
        mesh.material.emissive.setHex(0x546f70);
        mesh.material.emissiveMap=detailMaps.monitor;
        mesh.material.emissiveIntensity=.7;
      }
      return mesh;
    };
    const box=(x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>shape(new T.BoxGeometry(w,h,d),x,y,z,c);
    const padded = (x:number,y:number,z:number,w:number,h:number,d:number,c:number) => {
      const mesh = shape(new RoundedBoxGeometry(w,h,d,3,Math.min(.12,h/3)),x,y,z,c);
      mesh.castShadow = true;
      return mesh;
    };
    const surface = (x:number,y:number,z:number,w:number,d:number,kind:'tile'|'vinyl'|'ceiling',ceiling=false) => {
      const map=clinicSurface(kind);
      textures.push(map);
      map.repeat.set(w/(kind==='ceiling'?1.1:.75),d/(kind==='ceiling'?1.1:.75));
      const floor = new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshStandardMaterial({map,roughness:.78}));
      floor.position.set(x,y,z);
      floor.rotation.x=ceiling?Math.PI/2:-Math.PI/2;
      floor.receiveShadow=true;
      scene.add(floor);
    };
    const oval=(x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>{
      const mesh=shape(new T.SphereGeometry(1,16,12),x,y,z,c);mesh.scale.set(w,h,d);mesh.castShadow=true;return mesh;
    };
    const wall=(x:number,z:number,w:number,d:number,c=white)=>{
      box(x,1.5,z,w,3,d,c);walls.push({x,z,w,d});
    };
    const label=(text:string,x:number,y:number,z:number,rotation=0)=>{
      const surface=document.createElement('canvas');surface.width=768;surface.height=128;
      const ctx=surface.getContext('2d');
      if(!ctx) return;
      ctx.fillStyle='#203f43';ctx.fillRect(0,0,768,128);
      ctx.fillStyle='#fffdf2';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 51px system-ui';
      ctx.fillText(text,384,65,729);
      const texture=new T.CanvasTexture(surface);texture.colorSpace=T.SRGBColorSpace;textures.push(texture);
      const mesh=new T.Mesh(new T.PlaneGeometry(2.45,.41),new T.MeshBasicMaterial({map:texture,side:T.DoubleSide}));
      mesh.position.set(x,y,z);mesh.rotation.y=rotation;scene.add(mesh);
    };
    const bench=(x:number,z:number,w:number,d:number,h:number,c:number)=>{
      const top=padded(x,h,z,w,.13,d,c);
      if(c===wood)applySurface(top,'oak');
      for(const a of [-1,1]) for(const b of [-1,1])box(x+a*(w/2-.13),h/2,z+b*(d/2-.13),.12,h,.12,dark);
      walls.push({x,z,w,d});
    };

    surface(0,-.006,0,15.15,16.2,'tile');
    surface(0,3.02,0,15.15,16.2,'ceiling',true);
    const fixture=(x:number,z:number,w:number,d:number)=>{
      box(x,2.96,z,w,.085,d,0xd5d9d8);
      const diffuser=box(x,2.906,z,w-.08,.011,d-.06,0xffffff);
      diffuser.material.emissive.setHex(0xf2f7ff);
      diffuser.material.emissiveIntensity=.7;
    };
    for(const z of [-6,-2,2,6]) {
      fixture(0,z,1.05,1.65);
      const bounce = new T.PointLight(0xeef8ff, 11, 5, 2);
      bounce.position.set(0, 2.72, z);
      scene.add(bounce);
    }
    for(const x of [-4.6,4.6]) for(const z of [-3.8,3.8]) fixture(x,z,1.5,1.05);
    for(const x of [-1.54,1.54]) box(x,.003,0,.052,.004,15.8,0x5c837b);
    const trim=(x:number,z:number,w:number,d:number)=>box(x,.105,z,w,.205,d,0x9ca9a3);
    trim(0,-7.88,15,.06);
    trim(0,7.88,15,.06);
    trim(-7.42,0,.07,15.8);
    trim(7.42,0,.07,15.8);
    wall(-7.55,0,.2,16.2);wall(7.55,0,.2,16.2);
    wall(0,-8,15.1,.2);wall(0,8,15.1,.2);
    for(const sign of [-1,1]){
      const x=sign*1.65;
      for(const [z,d] of [[-6.08,3.84],[0,3.8],[6.08,3.84]]) {
        wall(x,z,.18,d);
        trim(x-sign*.11,z,.06,d);
        box(x-sign*.102,1.04,z,.045,.095,d-.12,0x9bada5);
      }
      wall(sign*4.58,0,5.78,.22);
      for(const z of [-3.05,3.05]){
        box(x,2.8,z,.21,.42,2.43,dark);
        for(const edge of [-1,1])box(x,1.4,z+edge*1.22,.25,2.8,.13,dark);
      }
    }
    label('OUTPATIENT CLINIC',0,2.31,-7.87);
    label('Diagnostics  /  Planning',0,1.79,-7.87);
    const planter = (x: number,z: number) => {
      const pot = shape(new T.CylinderGeometry(.22,.17,.32,18),x,.18,z,0xada293);
      pot.castShadow = true;
      const dirt = shape(new T.CircleGeometry(.193,18),x,.342,z,0x51453c);
      dirt.rotation.x=-Math.PI/2;
      for(let i=0;i<7;i++){
        const angle=i*2.4;
        const leaf=oval(x+Math.cos(angle)*.15,.46+i*.035,z+Math.sin(angle)*.14,.07,.24,.12,i%2?0x406b49:0x618153);
        leaf.rotation.z=Math.cos(angle)*.67;
        leaf.rotation.x=Math.sin(angle)*.47;
      }
      walls.push({x,z,w:.42,d:.42});
    };
    planter(1.27,-7.48);
    planter(-1.25,7.49);
    box(-1.48,1.38,5.65,.12,.23,.27,0xc4ced0);
    box(1.46,1.43,-5.58,.14,.45,.24,0xa44036);

    // Wall fixtures and door casings add depth without narrowing walkable paths.
    for(const sign of [-1,1])for(const z of [-3.05,3.05]){
      const x=sign*1.52;
      box(x,2.56,z,.052,.07,2.52,0xb6c4c2);
      for(const edge of [-1,1])box(x,1.34,z+edge*1.235,.05,2.65,.048,0xb6c4c2);
    }
    for(const z of [-6.8,6.75]){
      box(1.48,1.65,z,.085,.46,.64,0xdde5e3);
      box(1.42,1.65,z,.025,.38,.54,0x5c7a7d);
    }
    const cabinet=(x:number,z:number,w:number,d:number,front:1|-1)=>{
      box(x,.49,z,w,.87,d,0xd0d9d4);
      applySurface(box(x,.965,z,w+.04,.065,d+.035,wood),'oak');
      const frontZ=z+front*(d/2+.014);
      for(const dx of [-w*.25,w*.25]){
        box(x+dx,.49,frontZ,w*.47,.76,.024,0xe2e8e4);
        const handle=padded(x+dx,.73,frontZ+front*.027,.135,.027,.035,0x73898b);
        handle.material.metalness=.45;
      }
      walls.push({x,z,w,d});
    };
    const bottle=(x:number,y:number,z:number,color:number)=>{
      shape(new T.CylinderGeometry(.054,.058,.17,16),x,y+.085,z,color);
      shape(new T.CylinderGeometry(.028,.034,.053,14),x,y+.191,z,0xdde9e5);
      box(x,y+.21,z+.027,.073,.025,.029,0xdde9e5);
    };

    let disposed = false;
    let seatedPatient: ReturnType<typeof makeSeatedPatient> | undefined;
    stations.forEach(({id,x,z},i)=>{
      const room=clinicRooms.find(item=>item.id===id)!;
      const sign=Math.sign(x);
      surface(sign*4.6,.008,z,5.7,5.92,'vinyl');
      trim(sign*4.6,z > 0 ? .15 : -.15,5.72,.05);
      const panelX=sign*7.29;
      box(panelX,1.73,z+1.58,.045,1.04,1.75,0xd7dddc);
      box(panelX-sign*.031,1.73,z+1.58,.024,.91,1.62,id==='lab'?0xc4d4de:0xe5edf1);
      for(let slat=0;slat<6;slat++)box(panelX-sign*.046,1.38+slat*.135,z+1.58,.024,.025,1.6,0xc1c9c9);

      box(sign*7.39,1.5,z,.08,2.95,5.65,palette[i]);
      label(room.name,sign*1.53,2.8,z,-sign*Math.PI/2);
      label(room.name,sign*7.31,2.38,z,-sign*Math.PI/2);
      const marker=box(x,.024,z,.68,.032,.68,0xe2c579);marker.rotation.y=Math.PI/4;
      const roomLight = new T.PointLight(id==='consult'||id==='plan'?0xffebd1:0xe4f6ff,16,7,2);
      roomLight.position.set(sign*4.3,2.79,z-.45);
      scene.add(roomLight);
      if(id==='consult'){
        const px=-5.97,pz=z-.5;
        const seat = Math.PI / 3.3;
        bench(px,pz,1.05,1.05,.54,0x538d78);
        const back = padded(px-.36,.94,pz-.25,1,.83,.16,0x538d78);
        back.rotation.y=seat;
        applySurface(back,'fabric');
        seatedPatient = makeSeatedPatient();
        seatedPatient.figure.position.set(px,0,pz);
        seatedPatient.figure.rotation.y=seat;
        scene.add(seatedPatient.figure);
        const readingLamp = new T.PointLight(0xffdeb0,13,4,2);
        readingLamp.position.set(-5.1,2.1,pz+1);
        scene.add(readingLamp);
        // Individual curtain folds soften the window wall.
        for(let fold=0;fold<13;fold++){
          const curtain=oval(-7.12,1.65,z+1.01+fold*.11,.075,1.07,.085,fold%2 ? 0xa5ad98 : 0x929d87);
          curtain.castShadow=false;
        }
        label(patient,px,2.09,pz-.13);
        bench(-5.0,z+1.58,1.2,.73,.71,wood);
        box(-5.03,.799,z+1.52,.42,.025,.29,0xeceae3);
        box(-4.9,.818,z+1.52,.012,.012,.2,dark);
        cabinet(-6.55,z-1.84,1.08,.57,1);
        bottle(-6.8,1,z-1.83,0xa5c6bf);
        applySurface(box(-5.03,.817,z+1.52,.37,.012,.25,white),'document');

      } else if(id==='exam'){
        new GLTFLoader().load(roomAsset, gltf => {
          if (disposed) {
            gltf.scene.traverse(item => { if (item instanceof T.Mesh) item.geometry.dispose(); });
            return;
          }
          gltf.scene.position.set(4.58,0,z);
          gltf.scene.scale.setScalar(.8);
          gltf.scene.traverse(item => { if (item instanceof T.Mesh) { item.castShadow=true;item.receiveShadow=true; } });
          scene.add(gltf.scene);
          renderer.shadowMap.needsUpdate=true;
          needsDraw=true;
        }, undefined, () => console.warn('Blender room furnishings unavailable.'));
      } else {
        bench(sign*5.97,z-.7,1.99,1.03,.89,id==='lab'?white:wood);
        box(sign*6.3,1.22,z-.73,.72,.53,.4,dark);
        applySurface(box(sign*6.3,1.24,z-.516,.57,.35,.02,0x80afad),id==='lab'?'monitor':'document');
        cabinet(sign*6.45,z-2.18,1.35,.6,1);
        if(id==='lab'){
          bottle(-6.55,1,z-2.12,0xdfcf9d);
          const analyzer=padded(-6.42,1.14,z-.65,.61,.42,.58,0xe4e8e4);
          analyzer.material.roughness=.42;
          box(-6.42,1.19,z-.35,.41,.08,.016,0x51646b);
          box(-6.42,1.08,z-.35,.28,.024,.019,0x6a8285);
        } else {
          applySurface(box(5.53,.978,z-.31,.28,.01,.38,white),'document');
          const keyboard=padded(6.26,.984,z-.23,.48,.031,.18,0x34434b);
          keyboard.material.roughness=.77;
        }
        if(id==='lab')for(let tube=0;tube<5;tube++)box(-5.8+tube*.11,1.08,z-.38,.064,.25,.068,tube%2?0x9e657d:0x477d80);
        else for(let paper=0;paper<3;paper++)box(5.45,.98+paper*.034,z-.36,.46,.026,.42,paper%2?white:0xc8a365);
      }
    });

    let yaw=0,pitch=0,last=0;
    let currentLocation: RoomId | 'corridor' = 'corridor';
    let drag:{x:number;y:number}|undefined;
    const moveLook=(dx:number,dy:number)=>{
      yaw-=dx*.004;pitch=T.MathUtils.clamp(pitch-dy*.004,-1.1,1.1);
    };
    const pointerDown=(e:PointerEvent)=>{ canvas.focus(); drag={x:e.clientX,y:e.clientY}; canvas.setPointerCapture(e.pointerId); };
    const pointerMove=(e:PointerEvent)=>{if(drag){moveLook(e.clientX-drag.x,e.clientY-drag.y);drag={x:e.clientX,y:e.clientY};}};
    const pointerEnd=()=>{drag=undefined;};
    const activeKeys=['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','e'];
    const keyDown=(event:KeyboardEvent)=>{
      const key=event.key.toLowerCase();
      if(!activeKeys.includes(key))return;
      event.preventDefault();keys.current.add(key);
      if(key==='e'&&!event.repeat&&nearby.current)activate.current(nearby.current.id);
    };
    const keyUp=(e:KeyboardEvent)=>keys.current.delete(e.key.toLowerCase());
    const clear=()=>keys.current.clear();
    const lost=(event:Event)=>{event.preventDefault();setFailed(true);};
    canvas.addEventListener('keydown',keyDown);canvas.addEventListener('keyup',keyUp);
    canvas.addEventListener('blur',clear);window.addEventListener('blur',clear);
    canvas.addEventListener('pointerdown',pointerDown);canvas.addEventListener('pointermove',pointerMove);
    canvas.addEventListener('pointerup',pointerEnd);canvas.addEventListener('pointercancel',pointerEnd);
    canvas.addEventListener('webglcontextlost',lost);
    let needsDraw=true;
    const resize=new ResizeObserver(()=>{
      camera.aspect=host.clientWidth/Math.max(1,host.clientHeight);
      camera.updateProjectionMatrix();renderer.setSize(host.clientWidth,host.clientHeight);needsDraw=true;
    });
    resize.observe(host);
    const canMove=(x:number,z:number)=>!walls.some(w=>Math.abs(x-w.x)<w.w/2+.26 && Math.abs(z-w.z)<w.d/2+.26);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let markerX = NaN, markerZ = NaN, markerYaw = NaN, previousPitch = NaN;
    renderer.setAnimationLoop((time)=>{
      const dt=Math.min(.08,(time-(last||time))/1000);last=time;
      const has=(key:string)=>Number(keys.current.has(key));
      yaw+=(has('arrowleft')-has('arrowright'))*dt*1.65;
      pitch=T.MathUtils.clamp(pitch+(has('arrowup')-has('arrowdown'))*dt*1.3,-1.1,1.1);
      camera.rotation.set(pitch,yaw,0);
      const forward=has('w')-has('s'), right=has('d')-has('a');
      const speed=dt*3.1/Math.max(1,Math.hypot(forward,right));
      const dx=(Math.cos(yaw)*right-Math.sin(yaw)*forward)*speed;
      const dz=(-Math.cos(yaw)*forward-Math.sin(yaw)*right)*speed;
      const p=camera.position;
      if(canMove(p.x+dx,p.z))p.x+=dx;
      if(canMove(p.x,p.z+dz))p.z+=dz;
      if (p.x !== markerX || p.z !== markerZ || yaw !== markerYaw) {
        markerX=p.x; markerZ=p.z; markerYaw=yaw; needsDraw=true;
        const marker=playerMarker.current;
        if (marker) {
          marker.style.left = `${50 + p.x * 4.1}%`;
          marker.style.top = `${50 + p.z * 4.1}%`;
          marker.style.transform = `translate(-50%, -50%) rotate(${-yaw}rad)`;
        }
      }
      const region = Math.abs(p.x) > 1.85
        ? stations.find(item => Math.sign(item.x) === Math.sign(p.x) && Math.sign(item.z) === Math.sign(p.z))?.id ?? 'corridor'
        : 'corridor';
      if(region !== currentLocation){ currentLocation=region;setLocation(region); }
      const station=stations.find(s=>Math.hypot(s.x-p.x,s.z-p.z)<1.65);
      const next=clinicRooms.find(r=>r.id===station?.id);
      if(next!==nearby.current){nearby.current=next;setTarget(next);}
      if (pitch!==previousPitch) { previousPitch=pitch; needsDraw=true; }
      if (seatedPatient && region==='consult' && !reduceMotion.matches) {
        const {figure, torso, face} = seatedPatient;
        torso.scale.y=1+Math.sin(time*.0024)*.012;
        face.position.y=1.57+Math.sin(time*.0024)*.005;
        const direction=Math.atan2(p.x-figure.position.x,p.z-figure.position.z)-figure.rotation.y;
        const headTurn=T.MathUtils.clamp(Math.atan2(Math.sin(direction),Math.cos(direction)),-.42,.42);
        face.rotation.y=T.MathUtils.lerp(face.rotation.y,headTurn,Math.min(1,dt*3));
        needsDraw=true;
      }
      if (needsDraw) { renderer.render(scene,camera); needsDraw=false; }
    });
    return ()=>{
      disposed=true;
      renderer.setAnimationLoop(null);resize.disconnect();window.removeEventListener('blur',clear);
      canvas.removeEventListener('webglcontextlost',lost);clear();nearby.current=undefined;
      scene.traverse(obj=>{if(obj instanceof T.Mesh){obj.geometry.dispose();obj.material.dispose();}});
      textures.forEach(texture=>texture.dispose());renderer.dispose();renderer.forceContextLoss();canvas.remove();
    };
  },[patient,failed]);

  const hold=(key:string)=>({
    onPointerDown:(event:React.PointerEvent<HTMLButtonElement>)=>{event.currentTarget.setPointerCapture(event.pointerId);keys.current.add(key);},
    onPointerUp:()=>keys.current.delete(key),
    onPointerCancel:()=>keys.current.delete(key),
    onLostPointerCapture:()=>keys.current.delete(key),
    onKeyDown:(event:React.KeyboardEvent)=>{if(event.key===' '||event.key==='Enter')keys.current.add(key);},
    onKeyUp:()=>keys.current.delete(key),
    onBlur:()=>keys.current.delete(key),
  });

  const locationName = location === 'corridor' ? 'Corridor' : clinicRooms.find(room => room.id === location)?.name;
  return <section ref={shell} className={'walk-clinic' + (expanded ? ' walk-expanded' : '')} aria-label="Walkable clinic">
    <header className="walk-header"><div><h2>{locationName} <span className="walk-patient-title">· {patient}</span></h2><p>WASD to walk · Drag to look · E at a station</p></div>
      <div className="walk-header-actions"><button type="button" className="walk-fullscreen" onClick={onChart}>Patient chart</button>
      {!failed && <button type="button" className="walk-fullscreen" onClick={() => void toggleFullscreen()}>
        {fullScreen || expanded ? 'Exit fullscreen' : 'Fullscreen'}
      </button>}</div>
    </header>
    <ul className="simulation-checklist" aria-label="Visit progress">
      {([['interview','Interview'],['exam','Examination'],['tests','Tests'],['plan','Assessment']] as const).map(([id,label])=>
        <li key={id} className={progress[id]?'done':''}><span aria-hidden="true">{progress[id]?'✓':'○'}</span> {label}<span className="sr-only">{progress[id]?' recorded':' not recorded'}</span></li>)}
    </ul>
    <div className={'simulation-stage'+(toolOpen?' has-tool':'')}>
    {failed ? <div className="simulation-fallback"><p role="status">The 3D view is unavailable on this device.</p>
      {clinicRooms.map(room=><button className="walk-fullscreen" key={room.id} onClick={()=>activate.current(room.id)}>{room.name}</button>)}
    </div> : <>
      <div className="walk-screen"><div className="walk-viewport" ref={viewport}/><div className="walk-reticle" aria-hidden="true">+</div>
        <div className="walk-minimap" role="img" aria-label={'Clinic minimap. Current location: '+locationName}>
          <div className="walk-minimap-plan" aria-hidden="true">
            <span className={location==='lab'?'here':''} title="Diagnostics Lab">Lab</span>
            <span className={location==='plan'?'here':''} title="Care Planning Office">Plan</span>
            <span className={location==='consult'?'here':''} title="Consultation Suite">Consult</span>
            <span className={location==='exam'?'here':''} title="Examination Bay">Exam</span>
            <span className={'walk-minimap-passage '+(location==='corridor'?'here':'')}/>
          </div>
          <span className="walk-minimap-player" ref={playerMarker} aria-hidden="true"/>
        </div>
        <div className="walk-prompt" aria-live="polite">{target ? target.name + ' · E to interact' : 'Walk through a doorway to reach a station.'}</div>
      </div>
    </>}
    {toolOpen && <aside className="simulation-dock" aria-label="Clinical station">
      <div className="simulation-dock-bar"><span>Clinical station</span><button type="button" onClick={returnToFloor}>{failed ? 'Close station' : 'Back to walking'}</button></div>
      {children}
    </aside>}
    </div>
    {!failed && <div className="walk-controls" aria-label="Movement controls" hidden={toolOpen}>
        <button type="button" {...hold('w')}>Forward</button><button type="button" {...hold('s')}>Back</button>
        <button type="button" {...hold('a')}>Step left</button><button type="button" {...hold('d')}>Step right</button>
        <button type="button" {...hold('arrowleft')}>Turn left</button><button type="button" {...hold('arrowright')}>Turn right</button>
        <button type="button" className="primary" disabled={!target} onClick={()=>target&&activate.current(target.id)}>{target?.task ?? 'Approach a station'}</button>
      </div>}
  </section>;
}
