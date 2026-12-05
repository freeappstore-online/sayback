import { useEffect, useRef, useState } from 'react';
import { loadTakes } from './audio/clips';
import { countSaved, downloadAll, wantedClips, type Progress, type Wanted } from './audio/offline';

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;

/** Profile section: save every recording on this device so all of the pack plays offline. The core phrases are always saved. */
export function OfflineDownload() {
  const [wanted, setWanted] = useState<Wanted[]>([]);
  const [saved, setSaved] = useState(0);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<'checking' | 'ready' | 'error'>('checking');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const mounted = useRef(true);
  const download = useRef<AbortController | null>(null);
  const supported = typeof caches !== 'undefined';

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; download.current?.abort(); };
  }, []);

  useEffect(() => {
    if (!supported) return;
    let on = true;
    const controller = new AbortController();
    setPhase('checking'); setError(''); setProgress(null);
    void (async () => {
      try {
        const list = wantedClips(await loadTakes());
        if (!on) return;
        const n = await countSaved(list, caches, controller.signal);
        if (on) { setWanted(list); setSaved(n); setPhase('ready'); }
      } catch {
        if (on) { setError('Could not check saved recordings on this device. Please try again.'); setPhase('error'); }
      }
    })();
    return () => { on = false; controller.abort(); };
  }, [supported, attempt]);

  if (!supported) return null;
  const start = async () => {
    if (download.current) return;
    const controller = new AbortController();
    download.current = controller;
    setBusy(true); setError(''); setProgress(null);
    try {
      const result = await downloadAll(wanted, (next) => { if (mounted.current) setProgress(next); }, { signal: controller.signal });
      if (mounted.current) setSaved(result.done);
    } catch {
      controller.abort();
      if (mounted.current) setError('Could not download recordings on this device. Please try again.');
    } finally {
      if (download.current === controller) download.current = null;
      if (mounted.current) setBusy(false);
    }
  };
  const missing = wanted.length - saved;
  return (
    <section aria-labelledby="offline-heading" data-testid="offline-download">
      <h3 id="offline-heading">Offline</h3>
      <p className="hint">The most useful phrases are always available offline. Download all recordings to practise every phrase without a connection. They take about {megabytes(missing * __AVG_CLIP_BYTES__)} and stay on this device. Keep Settings open while downloading; recordings already saved are kept if you leave.</p>
      <p role="status" data-testid="offline-status">
        {phase === 'checking' ? 'Checking saved recordings...'
          : error ? error
          : wanted.length === 0 ? 'No recordings are available to download yet'
          : busy && progress ? `Downloading ${progress.done} of ${progress.total} recordings (${megabytes(progress.bytes)})`
          : missing === 0 ? `All ${wanted.length} recordings are saved on this device`
          : progress && progress.failed > 0 ? `${progress.failed} recording${progress.failed === 1 ? '' : 's'} could not be downloaded. ${saved} of ${wanted.length} are saved; try again when online`
          : `${saved} of ${wanted.length} recordings are saved on this device`}
      </p>
      {phase === 'error'
        ? <button type="button" onClick={() => setAttempt((n) => n + 1)}>Retry checking saved recordings</button>
        : <button type="button" disabled={busy || phase === 'checking' || wanted.length === 0 || missing === 0} onClick={() => void start()}>Download all for offline</button>}
    </section>
  );
}
