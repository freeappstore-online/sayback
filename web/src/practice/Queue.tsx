import { useState } from 'react';
import type { Playable } from '../data/packLoader';

/** The queue, 50 entries at a time (more on request), always including the current one. */
export function Queue({ title, headings, queue, index, reverse, hideTarget, onChoose }: {
  title: string; /** A heading above the item at each index: the conversation it starts (sayback#34). */ headings?: Map<number, string>; queue: Playable[]; index: number; reverse: boolean; hideTarget: boolean; onChoose: (i: number) => void;
}) {
  const [more, setMore] = useState(0);
  const shown = Math.max(50 + more, index + 1);
  return (
    <section>
      <h2>{title}</h2>
      <ol>
        {queue.slice(0, shown).map((e, i) => (
          <li key={e.id}>
            {headings?.has(i) && <h3 className="queue-heading">{headings.get(i)}</h3>}
            <button className={i === index ? 'selected' : ''} aria-current={i === index ? 'true' : undefined} onClick={() => onChoose(i)}>
              <span>{e.speaker && `${e.speaker}: `}{reverse ? e.zh : e.en}</span>
              {!hideTarget && <span>{reverse ? e.en : e.zh}</span>}
            </button>
          </li>
        ))}
        {queue.length > shown && <li><button type="button" className="show-more" onClick={() => setMore((n) => n + 100)}>Show more ({queue.length - shown} more)</button></li>}
      </ol>
    </section>
  );
}
