// Draws a small picture of a 3D character in the browser, so the Studio grid can show what each model looks like.
// Three.js comes from jsDelivr at a fixed version (0.160.0), the same as the showcase.
const THREE_URL="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
const GLTF_URL="https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js";

export async function renderCharacterThumb(url,size=256){
  const THREE=await import(/* webpackIgnore: true */ THREE_URL);
  const {GLTFLoader}=await import(/* webpackIgnore: true */ GLTF_URL);
  const gltf=await new Promise((resolve,reject)=>new GLTFLoader().load(url,resolve,undefined,reject));
  const model=gltf.scene;
  // A precise box follows the real geometry, including skinned characters, so the framing is right.
  model.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(model,true);
  const sphere=box.getBoundingSphere(new THREE.Sphere());
  model.position.sub(sphere.center);

  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
  renderer.setPixelRatio(1);
  renderer.setSize(size,size);
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  try{
    const scene=new THREE.Scene();
    scene.add(model);
    scene.add(new THREE.HemisphereLight(0xcfe6ff,0x1a1030,1.6));
    const key=new THREE.DirectionalLight(0xffffff,2.2);
    key.position.set(2,4,3);
    scene.add(key);

    // Back the camera off until the whole model fits the square, with a little margin.
    const fov=30;
    const radius=Math.max(sphere.radius,0.01);
    const dist=radius/Math.sin((fov*Math.PI/180)/2)*1.08;
    const camera=new THREE.PerspectiveCamera(fov,1,0.01,1000);
    camera.position.set(0,0,dist);
    camera.lookAt(0,0,0);
    renderer.render(scene,camera);
    return renderer.domElement.toDataURL("image/png");
  }finally{
    renderer.dispose();
  }
}
