"use client";
import {useEffect,useRef} from "react";

// 3D showcase: loads the chosen character and background, lets you drag the character across the floor,
// and orbit the camera. Three.js is loaded from jsDelivr at a fixed version (0.160.0).
const THREE_URL="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
const GLTF_URL="https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js";
const ORBIT_URL="https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js";

const fileUrl=p=>`/api/studio/file?path=${encodeURIComponent(p)}`;
const isImage=p=>/\.(png|jpe?g|webp)$/i.test(p);

export default function StudioShowcase({character,background,status,onStatus,scale=1}){
  const mount=useRef(null);
  const api=useRef({});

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

      // Glowing floor ring that marks where the character stands.
      const ring=new THREE.Mesh(
        new THREE.RingGeometry(0.75,0.95,64),
        new THREE.MeshBasicMaterial({color:0x22d3ee,transparent:true,opacity:0.8,side:THREE.DoubleSide})
      );
      ring.rotation.x=-Math.PI/2; ring.position.y=0.01; scene.add(ring);
      const floor=new THREE.Mesh(new THREE.CircleGeometry(12,64),new THREE.MeshStandardMaterial({color:0x0a131a,roughness:0.9}));
      floor.rotation.x=-Math.PI/2; scene.add(floor);

      const controls=new OrbitControls(camera,renderer.domElement);
      controls.enableDamping=true; controls.enablePan=false;
      controls.minDistance=3.8; controls.maxDistance=9;  // at 3.8 m a 1.8 m character always fits the frame
      controls.target.set(0,1,0); controls.update();

      const holder=new THREE.Group(); scene.add(holder); // the character lives here
      const backdropHolder=new THREE.Group(); scene.add(backdropHolder);
      const loader=new GLTFLoader();
      let model=null, mixer=null, dragging=false;
      const raycaster=new THREE.Raycaster(), pointer=new THREE.Vector2(), groundHit=new THREE.Vector3();
      const ground=new THREE.Plane(new THREE.Vector3(0,1,0),0);

      function setPointer(e){
        const r=renderer.domElement.getBoundingClientRect();
        pointer.x=((e.clientX-r.left)/r.width)*2-1;
        pointer.y=-((e.clientY-r.top)/r.height)*2+1;
        raycaster.setFromCamera(pointer,camera);
      }
      function onDown(e){
        if(!model)return;
        setPointer(e);
        const hit=raycaster.intersectObject(model,true);
        if(hit.length){dragging=true;controls.enabled=false;renderer.domElement.style.cursor="grabbing";}
      }
      function onMove(e){
        if(!dragging)return;
        setPointer(e);
        if(raycaster.ray.intersectPlane(ground,groundHit)){
          holder.position.x=Math.max(-4,Math.min(4,groundHit.x));
          holder.position.z=Math.max(-4,Math.min(4,groundHit.z));
        }
      }
      function onUp(){dragging=false;controls.enabled=true;renderer.domElement.style.cursor="";}
      const dom=renderer.domElement;
      dom.addEventListener("pointerdown",onDown);
      window.addEventListener("pointermove",onMove);
      window.addEventListener("pointerup",onUp);
      dom.style.touchAction="none";

      const clock=new THREE.Clock();
      function tick(){
        frame=requestAnimationFrame(tick);
        const dt=clock.getDelta(), t=clock.elapsedTime;
        if(mixer)mixer.update(dt);
        if(model&&!model.userData.hasClip&&!dragging)holder.rotation.y=Math.sin(t*0.8)*0.35;
        if(model&&!dragging&&model.userData.hasClip===false){holder.position.y=Math.abs(Math.sin(t*2))*0.02;}
        ring.scale.setScalar(1+Math.sin(t*2.2)*0.03);
        controls.update();
        renderer.render(scene,camera);
      }
      tick();

      function onResize(){camera.aspect=w()/h();camera.updateProjectionMatrix();renderer.setSize(w(),h());}
      window.addEventListener("resize",onResize);

      async function fetchBuffer(p){
        const r=await fetch(fileUrl(p),{credentials:"same-origin"});
        if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(j.error||"Could not load that file.");}
        return r.arrayBuffer();
      }

      // Applies the user's size multiplier on top of the 1.8 m base, keeping the feet on the floor.
      api.current.setSize=k=>{
        if(!model||!model.userData.base)return;
        model.scale.setScalar(model.userData.base*k);
        const box=new THREE.Box3().setFromObject(model);
        const c=box.getCenter(new THREE.Vector3());
        model.position.set(-c.x,-box.min.y,-c.z);
      };

      api.current.loadCharacter=async p=>{
        onStatus?.("Loading character…");
        try{
          const buf=await fetchBuffer(p);
          const gltf=await new Promise((res,rej)=>loader.parse(buf,"",res,rej));
          if(!alive)return;
          if(model)holder.remove(model);
          model=gltf.scene;
          const box=new THREE.Box3().setFromObject(model);
          const size=box.getSize(new THREE.Vector3());
          const s=1.8/Math.max(size.y,0.0001);
          model.userData.base=s;
          model.scale.setScalar(s*(api.current.size||1));
          box.setFromObject(model);
          const c=box.getCenter(new THREE.Vector3());
          model.position.set(-c.x,-box.min.y,-c.z);
          holder.add(model);
          holder.position.set(0,0,0);
          // Every character opens with the same framing, so its size on screen depends only on its real height.
          camera.position.set(0,1.5,6);
          controls.target.set(0,1,0);
          controls.update();
          mixer=null;
          model.userData.hasClip=gltf.animations.length>0;
          if(gltf.animations.length){mixer=new THREE.AnimationMixer(model);mixer.clipAction(gltf.animations[0]).play();}
          onStatus?.("");
        }catch(e){onStatus?.(e.message||"Could not load the character.");}
      };

      api.current.loadBackground=async p=>{
        while(backdropHolder.children.length){const o=backdropHolder.children.pop();o.traverse?.(n=>{n.geometry?.dispose();n.material?.map?.dispose?.();n.material?.dispose?.()});}
        if(!p)return;
        try{
          if(isImage(p)){
            const buf=await fetchBuffer(p);
            const blob=new Blob([buf]);
            const url=URL.createObjectURL(blob);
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
        }catch(e){onStatus?.(e.message||"Could not load the background.");}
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
    })().catch(e=>onStatus?.("The 3D viewer could not start: "+e.message));
    return ()=>{alive=false;cleanups.forEach(f=>f());api.current={};};
  },[]);

  useEffect(()=>{
    api.current.size=scale;
    api.current.setSize?.(scale);
  },[scale]);

  useEffect(()=>{
    let cancelled=false;
    const wait=setInterval(()=>{
      if(!api.current.ready)return;
      clearInterval(wait);
      if(!cancelled&&character)api.current.loadCharacter?.(character);
    },120);
    return ()=>{cancelled=true;clearInterval(wait)};
  },[character]);

  useEffect(()=>{
    let cancelled=false;
    const wait=setInterval(()=>{
      if(!api.current.ready)return;
      clearInterval(wait);
      if(!cancelled)api.current.loadBackground?.(background||"");
    },120);
    return ()=>{cancelled=true;clearInterval(wait)};
  },[background]);

  return (
    <div className="showcase">
      <div ref={mount} className="showcase-canvas"/>
      {!character&&<div className="showcase-hint">Pick a character below to bring it to the stage.</div>}
      {character&&<div className="showcase-hint">Drag the character to move it. Drag the background to turn the camera.</div>}
      {status&&<div className="showcase-status">{status}</div>}
    </div>
  );
}
