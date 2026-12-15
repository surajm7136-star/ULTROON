"use client";
import {useEffect,useState} from "react";

// A panel that can shrink to its header and expand again. Its open state is remembered on this device, per panel.
// Panels stay mounted while shrunk (hidden, not removed), so anything typed in them is kept.
export function usePanelOpen(key){
  const [open,setOpen]=useState(true);
  useEffect(()=>{
    try{const v=localStorage.getItem("ul-panel:"+key);if(v!==null)setOpen(v==="1")}catch{}
  },[key]);
  function toggle(){
    const n=!open;
    setOpen(n);
    try{localStorage.setItem("ul-panel:"+key,n?"1":"0")}catch{}
  }
  return [open,toggle];
}

export function PanelToggle({open,onToggle,name}){
  return (
    <button type="button" className="ul-panel-tog" aria-expanded={open}
      aria-label={`${open?"Shrink":"Expand"} ${name||"panel"}`} onClick={onToggle}>
      <span aria-hidden="true">{open?"▲":"▼"}</span>{open?"Shrink":"Expand"}
    </button>
  );
}
