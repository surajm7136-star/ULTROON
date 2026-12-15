"use client";
import {forwardRef,useEffect,useImperativeHandle,useRef} from "react";

// 3D stage: up to three characters side by side, one background, and the camera.
// Tap a character to make it move (its emote, or a hop if it has none). Drag it to place it.
// Drag the background to turn the camera. Three.js is loaded from jsDelivr at a fixed version (0.160.0).
const THREE_URL="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
const GLTF_URL="https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js";
const ORBIT_URL="https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js";

const fileUrl=p=>`/api/studio/file?path=${encodeURIComponent(p)}`;
const isImage=p=>/\.(png|jpe?g|webp)$/i.test(p);
const SPACING=1.6;   // metres between characters on the stage
const CLAMP=4;       // how far a character can be dragged from its place

const StudioShowcase=forwardRef(function StudioShowcase({cast=[],background,focus,status,onStatus,scale=1,onClips},ref){
  const mount=useRef(null);
  const api=useRef({});
  // Async scene code reads the latest props through this, so it never works from stale values.
  const latest=useRef({});
  latest.current={focus,scale,onStatus,onClips};

  // Play a named emote (or a random one) on a character, or let it say a line.
  useImperativeHandle(ref,()=>({
    play:(path,clip)=>api.current.play?.(path,clip),
    say:(path,text)=>api.current.say?.(path,text),
  }),[]);

  // Build the scene once.
  useEffect(()=>{
    let alive=true;
    let frame=0;
    const cleanups=[];
    (async()=>{
      const THREE=await import(/* webpackIgnore: true */ THREE_URL);
      const {GLTFLoader}=await import(/* webpackIgnore: true */ GLTF_URL);
      const {OrbitControls}=await import(/* webpackIgnore: true */ ORBIT_URL);
      if(!alive||!mount.current)return;
      const el=mount.current;
      const w=()=>el.clientWidth||320, h=()=>el.clientHeight||320;

      const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
      renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
      renderer.setSize(w(),h());
      renderer.outputColorSpace=THREE.SRGBColorSpace;
      el.appendChild(renderer.domElement);

      const scene=new THREE.Scene();
      const camera=new THREE.PerspectiveCamera(35,w()/h(),0.1,100);
      camera.position.set(0,1.5,6);

      scene.add(new THREE.HemisphereLight(0xcfe6ff,0x1a1030,1.1));
      const key=new THREE.DirectionalLight(0xffffff,2.2); key.position.set(3,6,4); scene.add(key);
      const rim=new THREE.DirectionalLight(0x22d3ee,1.6); rim.position.set(-4,3,-3); scene.add(rim);

      const floor=new THREE.Mesh(new THREE.CircleGeometry(14,64),new THREE.MeshStandardMaterial({color:0x0a131a,roughness:0.9}));
      floor.rotation.x=-Math.PI/2; scene.add(floor);

      const controls=new OrbitControls(camera,renderer.domElement);
      controls.enableDamping=true; controls.enablePan=false;
      controls.minDistance=3.8; controls.maxDistance=9;
      controls.target.set(0,1,0); controls.update();

      const stage=new THREE.Group(); scene.add(stage);            // the characters live here
      const backdropHolder=new THREE.Group(); scene.add(backdropHolder);
      const loader=new GLTFLoader();
      const entries=new Map();                                    // path -> entry, in stage order
      const raycaster=new THREE.Raycaster(), pointer=new THREE.Vector2(), groundHit=new THREE.Vector3();
      const ground=new THREE.Plane(new THREE.Vector3(0,1,0),0);
      const clock=new THREE.Clock();
      let syncToken=0;
      let down=null;   // a pointer that went down on a character: { entry, x, y, moved }

      function setPointer(e){
        const r=renderer.domElement.getBoundingClientRect();
        pointer.x=((e.clientX-r.left)/r.width)*2-1;
        pointer.y=-((e.clientY-r.top)/r.height)*2+1;
        raycaster.setFromCamera(pointer,camera);
      }
      function pick(e){
        setPointer(e);
        const hits=raycaster.intersectObjects([...entries.values()].map(x=>x.group),true);
        let o=hits[0]?.object;
        while(o&&!o.userData.entry)o=o.parent;
        return o?o.userData.entry:null;
      }

      function placeEntry(en){
        en.group.position.x=en.slot+en.drag.x;
        en.group.position.z=en.drag.z;
      }

      function onDown(e){
        const en=pick(e);
        if(!en)return;
        controls.enabled=false;
        down={entry:en,x:e.clientX,y:e.clientY,moved:false};
        renderer.domElement.style.cursor="grabbing";
      }
      function onMove(e){
        if(!down)return;
        if(!down.moved&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<6)return;
        down.moved=true;
        setPointer(e);
        if(raycaster.ray.intersectPlane(ground,groundHit)){
          const en=down.entry;
          en.drag.x=Math.max(-CLAMP,Math.min(CLAMP,groundHit.x))-en.slot;
          en.drag.z=Math.max(-CLAMP,Math.min(CLAMP,groundHit.z));
          placeEntry(en);
        }
      }
      function onUp(){
        if(!down)return;
        const en=down.entry, tapped=!down.moved;
        down=null;
        controls.enabled=true;
        renderer.domElement.style.cursor="";
        if(tapped)react(en);
      }
      const dom=renderer.domElement;
      dom.addEventListener("pointerdown",onDown);
      window.addEventListener("pointermove",onMove);
      window.addEventListener("pointerup",onUp);
      dom.style.touchAction="none";

      // ---- emotes
      function idleOf(en){return en.clips.find(c=>/idle/i.test(c))||en.clips[0]||null}
      function playClip(en,name,loop){
        if(!en.mixer||!en.actions[name])return;
        en.mixer.stopAllAction();
        const a=en.actions[name];
        a.reset();
        if(loop){a.setLoop(THREE.LoopRepeat,Infinity);}
        else{a.setLoop(THREE.LoopOnce,1);a.clampWhenFinished=true;}
        a.play();
        en.current=name;
      }
      function react(en){
        const emotes=en.clips.filter(c=>c!==idleOf(en));
        if(emotes.length){playClip(en,emotes[Math.floor(Math.random()*emotes.length)],false);}
        else{en.hopAt=clock.elapsedTime;}
      }

      // ---- one character
      async function fetchBuffer(p){
        const r=await fetch(fileUrl(p),{credentials:"same-origin"});
        if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(j.error||"Could not load that file.");}
        return r.arrayBuffer();
      }
      function applySize(en){
        en.model.scale.setScalar(en.base*(latest.current.scale||1));
        const box=new THREE.Box3().setFromObject(en.model);
        const c=box.getCenter(new THREE.Vector3());
        en.model.position.set(-c.x,-box.min.y,-c.z);
      }
      async function loadEntry(path){
        const buf=await fetchBuffer(path);
        const gltf=await new Promise((res,rej)=>loader.parse(buf,"",res,rej));
        const model=gltf.scene;
        const size=new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
        const group=new THREE.Group();
        group.add(model);
        const ringMat=new THREE.MeshBasicMaterial({color:0x22d3ee,transparent:true,opacity:0.8,side:THREE.DoubleSide});
        const ring=new THREE.Mesh(new THREE.RingGeometry(0.6,0.78,64),ringMat);
        ring.rotation.x=-Math.PI/2; ring.position.y=0.01; group.add(ring);
        const en={
          path,group,model,ring,ringMat,
          base:1.8/Math.max(size.y,0.0001),
          mixer:null,actions:{},clips:[],current:null,
          hasClip:gltf.animations.length>0,
          slot:0,drag:{x:0,z:0},phase:Math.random()*6,hopAt:null,
        };
        group.userData.entry=en;
        if(gltf.animations.length){
          en.mixer=new THREE.AnimationMixer(model);
          for(const clip of gltf.animations){
            let name=clip.name||"Clip"; let k=2;
            while(en.actions[name])name=`${clip.name||"Clip"} ${k++}`;
            en.actions[name]=en.mixer.clipAction(clip);
            en.clips.push(name);
          }
          en.mixer.addEventListener("finished",()=>{const idle=idleOf(en);if(idle)playClip(en,idle,true);});
          const idle=idleOf(en); if(idle)playClip(en,idle,true);
        }
        applySize(en);
        return en;
      }
      function disposeEntry(en){
        stage.remove(en.group);
        en.group.traverse(n=>{n.geometry?.dispose();if(n.material){(Array.isArray(n.material)?n.material:[n.material]).forEach(m=>{m.map?.dispose?.();m.dispose?.()})}});
      }

      // Brings the stage in line with the cast list: loads new characters, removes old ones, lays them out.
      async function syncCast(list){
        const token=++syncToken;
        for(const [p,en] of [...entries]){
          if(!list.includes(p)){disposeEntry(en);entries.delete(p);}
        }
        for(const p of list){
          if(entries.has(p))continue;
          latest.current.onStatus?.("Loading "+p.split("/").pop()+"…");
          try{
            const en=await loadEntry(p);
            if(!alive||token!==syncToken)return;
            entries.set(p,en);
            stage.add(en.group);
            latest.current.onClips?.(p,en.clips);
          }catch(e){
            latest.current.onStatus?.(e.message||"Could not load a character.");
          }
        }
        if(!alive||token!==syncToken)return;
        list.forEach((p,i)=>{const en=entries.get(p);if(en){en.slot=(i-(list.length-1)/2)*SPACING;placeEntry(en);}});
        const n=entries.size;
        const dist=6+Math.max(0,n-1)*1.6;
        camera.position.set(0,1.5,dist);
        controls.target.set(0,1,0);
        controls.maxDistance=Math.max(9,dist+1.5);
        controls.update();
        latest.current.onStatus?.("");
      }

      function tick(){
        frame=requestAnimationFrame(tick);
        const dt=clock.getDelta(), t=clock.elapsedTime;
        for(const en of entries.values()){
          if(en.mixer)en.mixer.update(dt);
          const focused=latest.current.focus===en.path;
          en.ringMat.color.setHex(focused?0xf59e0b:0x22d3ee);
          en.ring.scale.setScalar(1+Math.sin(t*2.2+en.phase)*0.03);
          let lift=0;
          if(!en.hasClip){
            en.group.rotation.y=Math.sin(t*0.8+en.phase)*0.35;
            if(en.hopAt!=null){
              const k=(t-en.hopAt)/0.6;
              if(k>=1)en.hopAt=null; else lift=Math.sin(k*Math.PI)*0.25;
            }
          }
          en.group.position.y=lift;
        }
        controls.update();
        renderer.render(scene,camera);
      }
      tick();

      function onResize(){camera.aspect=w()/h();camera.updateProjectionMatrix();renderer.setSize(w(),h());}
      window.addEventListener("resize",onResize);

      api.current.setCast=syncCast;
      api.current.setScale=()=>{for(const en of entries.values())applySize(en)};
      api.current.play=(path,clip)=>{
        const en=entries.get(path);
        if(!en)return;
        const name=clip&&en.actions[clip]?clip:en.clips.filter(c=>c!==idleOf(en))[0];
        if(name)playClip(en,name,false);else react(en);
      };
      api.current.say=(path,text)=>{
        const en=entries.get(path);
        if(!en)return;
        const idx=[...entries.keys()].indexOf(path);
        const talk=en.clips.find(c=>/talk|speak|say/i.test(c));
        if(talk)playClip(en,talk,false);else en.hopAt=clock.elapsedTime;
        try{
          if(window.speechSynthesis&&text){
            const u=new SpeechSynthesisUtterance(String(text).slice(0,200));
            u.pitch=idx%2?0.8:1.25;
            window.speechSynthesis.cancel();
            window.speechSynthesis.speak(u);
          }
        }catch{}
      };

      // ---- background
      api.current.setBackground=async p=>{
        while(backdropHolder.children.length){const o=backdropHolder.children.pop();o.traverse?.(n=>{n.geometry?.dispose();n.material?.map?.dispose?.();n.material?.dispose?.()});}
        if(!p)return;
        try{
          if(isImage(p)){
            const buf=await fetchBuffer(p);
            const url=URL.createObjectURL(new Blob([buf]));
            const tex=await new THREE.TextureLoader().loadAsync(url);
            URL.revokeObjectURL(url);
            tex.colorSpace=THREE.SRGBColorSpace;
            const aspect=tex.image.width/tex.image.height;
            const hgt=8, wid=hgt*aspect;
            const plane=new THREE.Mesh(new THREE.PlaneGeometry(wid,hgt),new THREE.MeshBasicMaterial({map:tex}));
            plane.position.set(0,hgt/2-0.5,-4.5);
            backdropHolder.add(plane);
          }else{
            const buf=await fetchBuffer(p);
            const gltf=await new Promise((res,rej)=>loader.parse(buf,"",res,rej));
            backdropHolder.add(gltf.scene);
          }
        }catch(e){latest.current.onStatus?.(e.message||"Could not load the background.");}
      };

      cleanups.push(()=>{
        cancelAnimationFrame(frame);
        window.removeEventListener("resize",onResize);
        window.removeEventListener("pointermove",onMove);
        window.removeEventListener("pointerup",onUp);
        dom.removeEventListener("pointerdown",onDown);
        controls.dispose();
        renderer.dispose();
        dom.remove();
      });
      api.current.ready=true;
    })().catch(e=>latest.current.onStatus?.("The 3D viewer could not start: "+e.message));
    return ()=>{alive=false;cleanups.forEach(f=>f());api.current={};};
  },[]);

  // Wait for the scene, then apply a prop. The scene builds asynchronously, so these poll until it is ready.
  function whenReady(fn){
    const wait=setInterval(()=>{
      if(!api.current.ready)return;
      clearInterval(wait);
      fn();
    },120);
    return ()=>clearInterval(wait);
  }

  const castKey=cast.join("|");
  useEffect(()=>whenReady(()=>api.current.setCast?.(cast)),[castKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(()=>{
    return whenReady(()=>api.current.setScale?.(scale));
  },[scale]);

  useEffect(()=>whenReady(()=>api.current.setBackground?.(background||"")),[background]);

  return (
    <div className="showcase">
      <div ref={mount} className="showcase-canvas"/>
      {!cast.length&&<div className="showcase-hint">Tap characters below to bring them to the stage (up to three).</div>}
      {cast.length>0&&<div className="showcase-hint">Tap a character to make it move. Drag to place it. Drag the background to turn the camera.</div>}
      {status&&<div className="showcase-status">{status}</div>}
    </div>
  );
});

export default StudioShowcase;
