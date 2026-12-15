"use client";
import {createContext,useContext,useMemo,useState} from "react";
import {Icon} from "./Icon";

// Panels in one group work like an accordion, with no buttons to manage:
// - Nothing is active at first, so every panel is open.
// - Clicking a panel makes it the active one, and every other panel in the group shrinks.
// - Clicking the active panel again opens everything back up.
// A panel outside a group (a single panel on its own) just toggles.
const PanelCtx=createContext(null);

export function PanelGroup({children}){
  const [active,setActive]=useState(null);
  const value=useMemo(()=>({active,setActive}),[active]);
  return <PanelCtx.Provider value={value}>{children}</PanelCtx.Provider>;
}

export function usePanelOpen(key){
  const ctx=useContext(PanelCtx);
  const [local,setLocal]=useState(true);
  if(!ctx)return [local,()=>setLocal(o=>!o)];
  const open=ctx.active===null||ctx.active===key;
  return [open,()=>ctx.setActive(ctx.active===key?null:key)];
}

export function PanelToggle({open,onToggle,name}){
  return (
    <button type="button" className="ul-panel-tog" aria-expanded={open}
      aria-label={`${open?"Shrink":"Expand"} ${name||"panel"}`} onClick={onToggle}>
      <Icon name={open?"chevron-up":"chevron-down"} size={16}/>
    </button>
  );
}
