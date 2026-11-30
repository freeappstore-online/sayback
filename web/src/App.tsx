import { useEffect, useState } from 'react';
import { ProfilePage, Shell, type ShellNavContext } from '@freeappstore/sdk/ui';
import { fas } from './fas';
import Practice, { type Position } from './Practice';
import { PracticeSettings } from './PracticeSettings';
import { loadSettings, saveSettings, type Settings } from './session';

const nav = [{ label: 'Practice', href: '/' }];
/** One screen to go back to: a plain link, not the SDK's collapsing menu, so it is always on screen. */
const practiceLink = ({ currentPath, onNavigate }: ShellNavContext) => (
  <nav aria-label="Main" className="practice-nav">
    <a href="/" aria-current={currentPath === '/' ? 'page' : undefined} onClick={(e) => { e.preventDefault(); onNavigate('/'); }}>Practice</a>
  </nav>
);
const currentPath = () => window.location.pathname.replace(/\/+$/, '') || '/';
const startPosition = (s: Settings): Position => ({ topic: s.defaultTopic, difficulty: s.defaultDifficulty, type: s.defaultType, index: 0 });

/**
 * Settings and the queue position live here, above both screens: Profile replaces Practice,
 * which stops playback as it unmounts, and the learner comes back to the same place.
 */
export default function App() {
  const [path, setPath] = useState(currentPath);
  const [settings, setSettings] = useState(loadSettings);
  const [position, setPosition] = useState(() => startPosition(settings));

  useEffect(() => {
    const sync = () => setPath(currentPath());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  const navigate = (href: string) => {
    const url = new URL(href, window.location.origin);
    window.history.pushState(null, '', `${url.pathname}${url.search}${url.hash}`);
    setPath(currentPath());
  };

  // A changed default filter also moves the main screen to it.
  const change = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    if ('defaultTopic' in patch || 'defaultDifficulty' in patch || 'defaultType' in patch) setPosition(startPosition(next));
    return saveSettings(next);
  };

  return (
    <Shell app={fas} appName="Sayback" nav={nav} renderNav={practiceLink} onNavigate={navigate} profileHref="/profile" headerAppearance={false}>
      {path === '/profile' ? (
        <ProfilePage app={fas} appName="Sayback" about="Listen to a phrase in English or Mandarin, think, and say it back. Your settings stay on this device.">
          <PracticeSettings settings={settings} onChange={change} />
        </ProfilePage>
      ) : (
        <Practice settings={settings} position={position} setPosition={setPosition} />
      )}
    </Shell>
  );
}
