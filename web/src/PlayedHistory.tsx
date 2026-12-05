import { useState } from 'react';
import { useToast } from '@freeappstore/sdk/ui';
import { findOwnOrPack, type Entry } from './data/packLoader';
import { clearPlayed, loadPlayed } from './played';
import { IconButton } from './ui/IconButton';
import { StarIcon, TrashIcon } from './ui/icons';
import { SpeakerBadge } from './ui/SpeakerBadge';

const PAGE = 100;

/** What was played, newest first, from this device (sayback#40). A shuffled session plays what is not in it, or is oldest in it, first. */
export default function PlayedHistory({ mine, favorites, onFavoritesChange }: { mine: Entry[]; favorites: string[]; onFavoritesChange: (ids: string[]) => boolean }) {
  const toast = useToast();
  const [played, setPlayed] = useState(loadPlayed);
  const [shown, setShown] = useState(PAGE);
  const clear = () => { if (clearPlayed()) setPlayed([]); else toast.show('Could not clear the history', { variant: 'error' }); };
  const toggleFavorite = (id: string) => {
    const next = favorites.includes(id) ? favorites.filter((saved) => saved !== id) : [...favorites, id];
    if (!onFavoritesChange(next)) toast.show('Could not save favorites on this device. Please try again.', { variant: 'error' });
  };
  return (
    <section className="my-phrases" aria-labelledby="history-heading">
      <div className="row"><h2 id="history-heading">History</h2>{played.length > 0 && <IconButton label="Clear history" icon={<TrashIcon />} onClick={clear} />}</div>
      <p className="hint">What you played, newest first: the last 1,000, kept on this device only. Shuffle plays what you have not heard, or heard longest ago, first.</p>
      {played.length === 0 ? <p>Nothing played yet.</p> : (
        <ol className="phrase-list history-list" data-testid="played">
          {played.slice(0, shown).map((p, i) => {
            const e = findOwnOrPack(p.id, mine);
            return (
              <li key={`${p.at}-${i}`}>
                <div className="history-entry">
                  <p lang="en" className="phrase-en">{e?.speaker && <SpeakerBadge speaker={e.speaker} />}{e?.en ?? p.id}</p>
                  {e && <p lang="zh-Hans">{e.zh}</p>}
                  <time className="hint" dateTime={new Date(p.at).toISOString()}>{new Date(p.at).toLocaleString()}</time>
                </div>
                {e && <IconButton className="history-favorite" label={favorites.includes(e.id) ? 'Remove from favorites' : 'Add to favorites'}
                  pressed={favorites.includes(e.id)} icon={<StarIcon filled={favorites.includes(e.id)} />} onClick={() => toggleFavorite(e.id)} />}
              </li>
            );
          })}
        </ol>
      )}
      {played.length > shown && <button type="button" className="chip show-more" onClick={() => setShown((n) => n + PAGE)}>Show more ({played.length - shown} more)</button>}
    </section>
  );
}
