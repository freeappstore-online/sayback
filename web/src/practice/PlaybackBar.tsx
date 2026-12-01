import { formatClock } from '../session';
import { IconButton } from '../ui/IconButton';
import { NextIcon, PauseIcon, PlayIcon, PreviousIcon, ReplayIcon, StopIcon } from '../ui/icons';

/** The playback controls and the queue position (top bar above phone width, bottom bar on a phone). */
export function PlaybackBar({ canPlay, canStop, running, paused, position, total, leftMs, onPlay, onPause, onResume, onMove, onReplay, onStop }: {
  canPlay: boolean; /** Something plays: a session, a tapped item or a recording. */ canStop: boolean; running: boolean; paused: boolean; position: number; total: number; leftMs: number | null;
  onPlay: () => void; onPause: () => void; onResume: () => void; onMove: (delta: number) => void; onReplay: () => void; onStop: () => void;
}) {
  const clock = running && leftMs !== null ? formatClock(leftMs) : null;
  return (
    <div className="playback" role="group" aria-label="Playback">
      <IconButton label="Previous" icon={<PreviousIcon />} onClick={() => onMove(-1)} disabled={!canPlay} />
      <IconButton primary label={!running ? 'Play' : paused ? 'Resume' : 'Pause'} icon={running && !paused ? <PauseIcon /> : <PlayIcon />}
        onClick={!running ? onPlay : paused ? onResume : onPause} disabled={!running && !canPlay} />
      <IconButton label="Next" icon={<NextIcon />} onClick={() => onMove(1)} disabled={!canPlay} />
      <IconButton label="Replay" icon={<ReplayIcon />} onClick={onReplay} disabled={!canPlay} />
      <IconButton label="Stop" icon={<StopIcon />} onClick={onStop} disabled={!canStop} />
      <span className="topbar-progress" data-testid="topbar-progress" title={clock ? `${clock} left` : undefined}>
        {total ? position + 1 : 0}/{total}{clock ? ` · ${clock}` : ''}
      </span>
    </div>
  );
}
