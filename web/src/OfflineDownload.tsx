import { useEffect, useState } from 'react';
import { loadTakes } from './audio/clips';
import { countSaved, downloadAll, wantedClips, type Progress, type Wanted } from './audio/offline';

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;

/** Profile section: save every recording on this device so all of the pack plays offline. The core phrases are always saved. */
export function OfflineDownload() {
  const [wanted, setWanted] = useState<Wanted[]>([]);
  const [saved, setSaved] = useState(0);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [busy, setBusy] = useState(false);
  const supported = typeof caches !== 'undefined';

  useEffect(() => {
    if (!supported) return;
    let on = true;
    void loadTakes().then(async (takes) => {
      const list = wantedClips(takes);
      const n = await countSaved(list);
      if (on) { setWanted(list); setSaved(n); }
    });
    return () => { on = false; };
  }, [supported]);

  if (!supported) return null;
  const start = async () => {
    setBusy(true);
    const result = await downloadAll(wanted, setProgress);
    setSaved(result.done);
    setBusy(false);
  };
  const missing = wanted.length - saved;
  return (
    <section aria-labelledby="offline-heading" data-testid="offline-download">
      <h3 id="offline-heading">Offline</h3>
      <p className="hint">The most useful phrases are always available offline. Download all recordings to practise every phrase without a connection. They take about {megabytes(missing * __AVG_CLIP_BYTES__)} and stay on this device.</p>
      <p role="status" data-testid="offline-status">
        {wanted.length === 0 ? 'Checking saved recordings...'
          : busy && progress ? `Downloading ${progress.done} of ${progress.total} recordings (${megabytes(progress.bytes)})`
          : missing === 0 ? `All ${wanted.length} recordings are saved on this device`
          : progress && progress.failed > 0 ? `${progress.failed} recordings could not be downloaded. ${saved} of ${wanted.length} are saved; try again when online`
          : `${saved} of ${wanted.length} recordings are saved on this device`}
      </p>
      <button type="button" disabled={busy || wanted.length === 0 || missing === 0} onClick={() => void start()}>Download all for offline</button>
    </section>
  );
}
