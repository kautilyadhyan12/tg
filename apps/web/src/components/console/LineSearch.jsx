import { Search } from 'lucide-react';

/** The search box over a list of lines past `SEARCH_PAST` (33d-ii). `label` names what it searches. */
export default function LineSearch({ label, value, onChange }) {
  return (
    <label className="c-search w-full md:max-w-[360px]">
      <Search aria-hidden="true" className="w-[18px] h-[18px]" />
      <input type="search" aria-label={label} placeholder="Search" value={value} maxLength={80} onChange={(e) => onChange(e.target.value)} className="c-input" />
    </label>
  );
}
