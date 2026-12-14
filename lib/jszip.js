// Loads JSZip (the zip reader) from cdnjs, once per page.
let load=null;
export function loadJSZip(){
  if(typeof window!=="undefined"&&window.JSZip)return Promise.resolve(window.JSZip);
  if(!load)load=new Promise((res,rej)=>{
    const sc=document.createElement("script");
    sc.src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";
    sc.onload=()=>window.JSZip?res(window.JSZip):(load=null,rej(new Error("The zip reader did not load. Check your connection.")));
    sc.onerror=()=>{load=null;rej(new Error("The zip reader did not load. Check your connection."))};
    document.head.appendChild(sc);
  });
  return load;
}
