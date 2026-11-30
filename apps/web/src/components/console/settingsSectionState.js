import { createContext, useContext, useEffect } from 'react';

// ONE SECTION OF SETTINGS (V11-a). Settings shows one section at a time beside its side list,
// and keeps every other section on the page, out of sight, so what is typed in one is still
// there when staff come back to it. Each section tells the side list its state through this:
// a short line, whether it needs a look, and whether it holds changes not saved.

export const SettingsSectionContext = createContext(null);

/** True inside Settings' side list; a section drawn anywhere else is unchanged. */
export function useInSettings() {
  return useContext(SettingsSectionContext) !== null;
}

/** Whether this section is the one on screen: a box it opens over the page (Pair a Square
 *  Terminal, Disconnect Square?) waits while another section is shown. True outside Settings. */
export function useSettingsShown() {
  const section = useContext(SettingsSectionContext);
  return section === null || section.shown !== false;
}

/** Tell the side list this section's state. `line` is a short string (or undefined to keep
 *  the list's own), `attention` marks a section that needs a look, `unsaved` one holding
 *  changes not saved yet. */
export function useSettingsState({ line, attention = false, unsaved = false }) {
  const section = useContext(SettingsSectionContext);
  const report = section?.report;
  const id = section?.id;
  useEffect(() => {
    report?.(id, 'main', { line: typeof line === 'string' ? line : undefined, attention, unsaved });
  }, [report, id, line, attention, unsaved]);
}

/** A second form inside a section (another agreement, Before they book): only whether it holds
 *  changes not saved. The section reads Not saved while any of its forms does; a form that goes
 *  away takes its mark with it. */
export function useSettingsUnsaved(part, unsaved) {
  const section = useContext(SettingsSectionContext);
  const report = section?.report;
  const id = section?.id;
  useEffect(() => {
    report?.(id, part, { unsaved });
  }, [report, id, part, unsaved]);
  useEffect(() => () => report?.(id, part, { unsaved: false }), [report, id, part]);
}
