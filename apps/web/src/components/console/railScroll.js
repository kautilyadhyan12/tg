/** Scrolls `box` the least it can so that `line` is wholly inside it, with `margin` px to
 *  spare: the lit page in the menu's list, when it was opened from somewhere else than the
 *  menu (a button on another page, a link, a reload). A line already in view stays put. `cover` is
 *  how much of the bottom of `box` something pinned lies over. */
export function scrollToShow(box, line, margin = 8, cover = 0) {
  if (!box || !line) return;
  const b = box.getBoundingClientRect();
  const l = line.getBoundingClientRect();
  if (l.top < b.top) box.scrollTop -= b.top - l.top + margin;
  else if (l.bottom > b.bottom - cover) box.scrollTop += l.bottom - (b.bottom - cover) + margin;
}

/** The names of the menu's parts that go on below `edge`, the bottom of what is in sight: "Money, Community, Manage",
 *  or "More in Money" when it is one part's last lines. `parts` in the menu's order, each `{ name, bottom }`. */
export function namesBelow(parts, edge) {
  const names = parts.filter((part) => part.bottom > edge + 1).map((part) => part.name);
  if (names.length === 0) return 'More below';
  return names.length === 1 ? `More in ${names[0]}` : names.join(', ');
}

/** Those names as the strip has room for them, never cut: three, or the first two "and more". */
export function stripNames(words) {
  const names = words.split(', ');
  return names.length > 3 ? `${names[0]}, ${names[1]} and more` : words;
}

/** Which of the two scrolls the menu: its list, or (in a short window) the whole menu. */
export function railScroller(rail, nav) {
  if (nav && nav.scrollHeight > nav.clientHeight + 1) return nav;
  return rail ?? null;
}
