import { useState } from 'react';
import type { Playable } from '../data/packLoader';
import { SpeakerBadge } from '../ui/SpeakerBadge';

/**
 * The current entry and what comes after it, 50 at a time (more on request). What was played before it is in History
 * (sayback#44).
 */
export function Queue({ headings, queue, index, ahead, reverse, hideTarget, onChoose }: {
  /** In a session, the indices still to play in play order, so a shuffled session lists what really comes next. */
  ahead: number[] | null;
  /** A heading above the item at each index: the conversation it starts (sayback#34). The current one's is above the card. */
  headings: Map<number, string>; queue: Playable[]; index: number; reverse: boolean; hideTarget: boolean; onChoose: (i: number) => void;
}) {
  const [more, setMore] = useState(0);
  const next = ahead ?? queue.map((_, i) => i).slice(index);
  const shown = Math.min(next.length, 50 + more);
  return (
    <section>
      <h2>Queue</h2>
      <ol>
        {next.slice(0, shown).map((i, n) => { const e = queue[i]; return (
          <li key={e.id}>
            {n > 0 && headings.has(i) && <h3 className="queue-heading">{headings.get(i)}</h3>}
            <button className={i === index ? 'selected' : ''} aria-current={i === index ? 'true' : undefined} onClick={() => onChoose(i)}>
              <span>{e.speaker && <SpeakerBadge speaker={e.speaker} />}{reverse ? e.zh : e.en}</span>
              {!hideTarget && <span>{reverse ? e.en : e.zh}</span>}
            </button>
          </li>
        ); })}
        {next.length > shown && <li><button type="button" className="show-more" onClick={() => setMore((n) => n + 100)}>Show more ({next.length - shown} more)</button></li>}
      </ol>
    </section>
  );
}
