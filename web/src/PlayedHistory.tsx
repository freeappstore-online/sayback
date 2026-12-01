import { useState } from 'react';
import { useToast } from '@freeappstore/sdk/ui';
import { findPlayable, type Entry, type Playable } from './data/packLoader';
import { clearPlayed, loadPlayed } from './played';
import { IconButton } from './ui/IconButton';
import { TrashIcon } from './ui/icons';

const PAGE = 100;

/** What was played, newest first, from this device (sayback#40). A shuffled session plays what is not in it, or is oldest in it, first. */
export default function PlayedHistory({ mine }: { mine: Entry[] }) {
  const toast = useToast();
  const [played, setPlayed] = useState(loadPlayed);
  const [shown, setShown] = useState(PAGE);
  const lookup = (id: string): Playable | undefined => mine.find((e) => e.id === id) ?? findPlayable(id);
  const clear = () => { if (clearPlayed()) setPlayed([]); else toast.show('Could not clear the history', { variant: 'error' }); };
  return (
    <section className="my-phrases" aria-labelledby="history-heading">
      <div className="row"><h2 id="history-heading">History</h2>{played.length > 0 && <IconButton label="Clear history" icon={<TrashIcon />} onClick={clear} />}</div>
      <p className="hint">What you played, newest first: the last 1,000, kept on this device only. Shuffle plays what you have not heard, or heard longest ago, first.</p>
      {played.length === 0 ? <p>Nothing played yet.</p> : (
        <ol className="phrase-list" data-testid="played">
          {played.slice(0, shown).map((p, i) => {
            const e = lookup(p.id);
            return (
              <li key={`${p.at}-${i}`}>
                <div>
                  <p lang="en" className="phrase-en">{e?.speaker && `${e.speaker}: `}{e?.en ?? p.id}</p>
                  {e && <p lang="zh-Hans">{e.zh}</p>}
                </div>
                <time className="hint" dateTime={new Date(p.at).toISOString()}>{new Date(p.at).toLocaleString()}</time>
              </li>
            );
          })}
        </ol>
      )}
      {played.length > shown && <button type="button" className="chip show-more" onClick={() => setShown((n) => n + PAGE)}>Show more ({played.length - shown} more)</button>}
    </section>
  );
}
