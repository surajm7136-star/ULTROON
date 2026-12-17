"use client";
// The pixel mascot, redrawn as SVG from the original artwork so it can move:
// blinking, waving, bouncing and twinkling. Click it to jump.
import {useState} from "react";

const BODY="#D87757", SPARK="#0091FE", INK="#000000";

const css=`
.cm{display:block;overflow:visible;cursor:pointer;-webkit-tap-highlight-color:transparent}
.cm:focus-visible{outline:2px solid var(--amber);outline-offset:4px;border-radius:4px}
.cm-body{transform-box:view-box;transform-origin:600px 1200px;animation:cmBounce 2.6s ease-in-out infinite}
.cm-jump{transform-box:view-box;transform-origin:600px 1200px;animation:cmJump .7s cubic-bezier(.2,.7,.3,1) both}
.cm-eye{transform-box:fill-box;transform-origin:center;animation:cmBlink 4.6s infinite}
.cm-wave{transform-box:view-box;transform-origin:1050px 825px;animation:cmWave 3.8s ease-in-out infinite}
.cm-sp{transform-box:fill-box;transform-origin:center;animation:cmTwinkle 2.4s ease-in-out infinite}
.cm-sp.b{animation-delay:.6s}
.cm-sp.c{animation-delay:1.2s}
.cm-sp.d{animation-delay:1.8s}
@keyframes cmBounce{0%,100%{transform:translateY(0) scale(1,1)}10%{transform:translateY(0) scale(1.05,.92)}38%{transform:translateY(-70px) scale(.97,1.04)}48%{transform:translateY(0) scale(1,1)}}
@keyframes cmJump{0%{transform:translateY(0) rotate(0)}30%{transform:translateY(-200px) rotate(-6deg)}60%{transform:translateY(0) rotate(4deg)}80%{transform:translateY(-30px) rotate(0)}100%{transform:translateY(0) rotate(0)}}
@keyframes cmBlink{0%,91%,100%{transform:scaleY(1)}94%{transform:scaleY(.1)}97%{transform:scaleY(1)}}
@keyframes cmWave{0%,52%,100%{transform:rotate(0)}58%{transform:rotate(-40deg)}66%{transform:rotate(-8deg)}74%{transform:rotate(-40deg)}82%{transform:rotate(-8deg)}90%{transform:rotate(0)}}
@keyframes cmTwinkle{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.3;transform:scale(.6)}}
@media (prefers-reduced-motion:reduce){.cm *{animation:none!important}}
`;

export default function ClaudeMascot({size=34}){
  const [burst,setBurst]=useState(0);
  return (
    <svg
      className="cm"
      width={size}
      height={size}
      viewBox="0 0 1200 1200"
      role="img"
      aria-label="Claude mascot. Click to jump."
      tabIndex={0}
      shapeRendering="crispEdges"
      onClick={()=>setBurst(b=>b+1)}
      onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setBurst(b=>b+1)}}}
    >
      <style dangerouslySetInnerHTML={{__html:css}}/>

      {/* Sparkles */}
      <g fill={SPARK}>
        <g className="cm-sp"><rect x="525" y="0" width="75" height="75"/><rect x="475" y="75" width="175" height="50"/><rect x="400" y="125" width="325" height="75"/><rect x="475" y="200" width="175" height="50"/><rect x="525" y="250" width="75" height="75"/></g>
        <g className="cm-sp b"><rect x="975" y="100" width="75" height="50"/><rect x="925" y="150" width="175" height="75"/><rect x="975" y="225" width="75" height="50"/></g>
        <g className="cm-sp c"><rect x="775" y="300" width="75" height="75"/></g>
      </g>

      {/* Body, bouncing; the burst key restarts the jump when the mascot is clicked */}
      <g key={burst} className={burst?"cm-jump":""} style={{transformOrigin:"600px 1200px"}}>
        <g className="cm-body">
          <rect x="150" y="450" width="900" height="600" fill={BODY}/>
          <rect x="0" y="825" width="150" height="150" fill={BODY}/>
          <g className="cm-wave">
            <rect x="1050" y="825" width="150" height="150" fill={BODY}/>
          </g>
          <rect x="225" y="1050" width="75" height="150" fill={BODY}/>
          <rect x="375" y="1050" width="75" height="150" fill={BODY}/>
          <rect x="750" y="1050" width="75" height="150" fill={BODY}/>
          <rect x="900" y="1050" width="75" height="150" fill={BODY}/>
          <rect className="cm-eye" x="300" y="600" width="75" height="150" fill={INK}/>
          <rect className="cm-eye" x="825" y="600" width="75" height="150" fill={INK}/>
        </g>
      </g>
    </svg>
  );
}
