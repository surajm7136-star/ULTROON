// One icon set for the whole app: thin outline glyphs drawn in currentColor, so they follow the text colour.
// Used in place of emoji so every button and row looks like the same family.
const G={
  home:<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>,
  chat:<path d="M4 5h16v11H8l-4 4z"/>,
  layers:<><path d="M12 3 3 7.5 12 12l9-4.5z"/><path d="M3 12l9 4.5 9-4.5"/><path d="M3 16.5 12 21l9-4.5"/></>,
  sliders:<><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></>,
  bell:<><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/></>,
  user:<><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></>,
  key:<><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/></>,
  link:<><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></>,
  trash:<><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></>,
  volume:<><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6"/></>,
  mic:<><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></>,
  ear:<path d="M6 10a6 6 0 1 1 12 0c0 3-2 4-2 7a3 3 0 0 1-6 0"/>,
  play:<path d="M7 5v14l12-7z"/>,
  orb:<><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/></>,
  halfcircle:<><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z"/></>,
  square:<rect x="4" y="4" width="16" height="16" rx="2"/>,
  magnet:<path d="M6 3v8a6 6 0 0 0 12 0V3M6 7h4M14 7h4"/>,
  sparkles:<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>,
  reset:<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>,
  wave:<path d="M3 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0"/>,
  shield:<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>,
  folder:<path d="M3 6h6l2 2h10v11H3z"/>,
  download:<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>,
  info:<><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></>,
  film:<><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 9h4M3 15h4M17 9h4M17 15h4"/></>,
  globe:<><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></>,
  check:<path d="M5 12l4 4 10-10"/>,
  paperclip:<path d="M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7"/>,
  x:<path d="M6 6l12 12M18 6 6 18"/>,
  "chevron-down":<path d="M6 9l6 6 6-6"/>,
  "chevron-up":<path d="M6 15l6-6 6 6"/>,
  "arrow-left":<path d="M19 12H5M11 6l-6 6 6 6"/>,
  "arrow-right":<path d="M5 12h14M13 6l6 6-6 6"/>,
  external:<path d="M7 17 17 7M9 7h8v8"/>,
  copy:<><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></>,
  refresh:<path d="M4 4v6h6M20 20v-6h-6M5.6 14a7 7 0 0 0 12 2M18.4 10a7 7 0 0 0-12-2"/>,
  grid:<><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></>,
  image:<><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-6-6-8 8"/></>,
  power:<path d="M12 3v8M6.5 6.5a8 8 0 1 0 11 0"/>,
  dot:<circle cx="12" cy="12" r="2"/>,
};

export function Icon({name,size=20,className}){
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"
      className={"ul-icn"+(className?" "+className:"")}>
      {G[name]||G.dot}
    </svg>
  );
}
