/** A conversation line's speaker as a small round letter before its sentence; read aloud as "Speaker A" (sayback#54). */
export function SpeakerBadge({ speaker }: { speaker: string }) {
  return <span className="speaker" role="img" aria-label={`Speaker ${speaker}`} data-testid="speaker">{speaker}</span>;
}
