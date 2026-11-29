/** What a press did, said in one sentence where it was pressed (CLAUDE.md §4: a box opens under the thing that
 *  was pressed, and what happened is said in that same place). `said`: `{ text, bad }`, or null. */
export default function SaidHere({ said, as = 'p', className = '', style = undefined }) {
  if (said === null || said === undefined) return null;
  const Tag = as;
  return (
    <Tag
      className={`c-s14 c-w6 m-0 ${className}`.trim()}
      role={said.bad ? 'alert' : 'status'}
      style={{ ...style, color: said.bad ? 'var(--bad)' : 'var(--good)' }}
      data-testid="said-here"
    >
      {said.text}
    </Tag>
  );
}
