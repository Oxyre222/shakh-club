const outlines={
  sound:'M4 9h4l5-4v14l-5-4H4z M16 9q3 3 0 6 M18 6q6 6 0 12',
  muted:'M4 9h4l5-4v14l-5-4H4z M17 10l4 4m0-4-4 4',
  globe:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M3 12h18 M12 3q-8 9 0 18 8-9 0-18z',
  knight:'M5 21h14M6 18q0-4 5-8L7 13l-3-2 4-6 3-1 1-2 3 3q6 2 3 13z M10 7h.1',
  puzzle:'M3 6h6a2.6 2.6 0 1 1 5 0h5v5a2.6 2.6 0 1 1 0 5v4h-6a2.6 2.6 0 1 0-5 0H3z',
  report:'M4 20V5h3 M4 20h16 M8 15l4-4 3 2 5-7',
  friends:'M13 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M3 20v-2a7 6 0 0 1 14 0v2 M16 5a3 3 0 0 1 0 6 M18 14q4 1 3 6',
  link:'M9 14a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2 M15 10a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
  flip:'M4 8h14l-4-4 M20 16H6l4 4',
  zap:'M14 2 4 14h7l-1 8 10-13h-7z',
  board:'M4 4h16v16H4z M4 12h16 M12 4v16'
};
export function setIcon(node,name) {
  const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.6');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('stroke-linecap','round');
  path.setAttribute('d',outlines[name]||outlines.board);svg.append(path);node.replaceChildren(svg);node.setAttribute('aria-hidden','true');
}
