// Lets the Studio showcase load Three.js (the 3D library) from a CDN with plain module imports.
const importMap={
  imports:{
    three:"https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js",
    "three/addons/":"https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/",
  },
};

export default function StudioLayout({children}){
  return (
    <>
      <script type="importmap" dangerouslySetInnerHTML={{__html:JSON.stringify(importMap)}}/>
      {children}
    </>
  );
}
