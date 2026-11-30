import { useEffect, useState, type ReactNode } from 'react';
import { ProfilePage, Shell, type ShellNavContext } from '@freeappstore/sdk/ui';
import { fas } from './fas';
import Practice, { type Position } from './Practice';
import { PracticeSettings } from './PracticeSettings';
import { loadSettings, saveSettings, type Settings } from './session';

const nav = [{ label: 'Practice', href: '/' }];
const Icon = ({ children }: { children: ReactNode }) => (
  <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
const icons: Record<string, ReactNode> = {
  '/': <Icon><polygon points="6 3 20 12 6 21 6 3" /></Icon>,
  '/profile': <Icon><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></Icon>,
};
/** As in Radio: a fixed bottom tab bar with icons on phones, inline tabs from the sm breakpoint up. Profile is a tab here and the avatar on desktop. */
const tabBar = ({ items, currentPath, onNavigate }: ShellNavContext) => (
  <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-50 flex h-16 max-w-full items-stretch justify-around border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] sm:static sm:h-auto sm:justify-start sm:gap-1 sm:border-0 sm:bg-transparent sm:pb-0">
    {[...items, { label: 'Profile', href: '/profile' }].map((item) => (
      <a key={item.href} href={item.href} aria-current={currentPath.split('?')[0] === item.href ? 'page' : undefined}
        onClick={(e) => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && e.button === 0) { e.preventDefault(); onNavigate(item.href); } }}
        className={`flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center rounded px-1 text-xs text-ink focus-visible:outline-2 focus-visible:outline-accent aria-[current=page]:font-bold aria-[current=page]:text-accent sm:flex-none ${item.href === '/profile' ? 'sm:hidden' : ''}`}>
        {icons[item.href]}<span>{item.label}</span>
      </a>
    ))}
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
  // The Shell top bar slot the Practice screen renders its playback buttons into.
  const [controls, setControls] = useState<HTMLElement | null>(null);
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
    <Shell app={fas} appName="Sayback" nav={nav} renderNav={tabBar} onNavigate={navigate} profileHref="/profile" headerAppearance={false} headerActions={<div ref={setControls} className="topbar-slot" />}>
      <div className="pb-20 sm:pb-0">
      {path === '/profile' ? (
        <ProfilePage app={fas} appName="Sayback" about="Listen to a phrase in English or Mandarin, think, and say it back. Your settings stay on this device.">
          <PracticeSettings settings={settings} onChange={change} />
        </ProfilePage>
      ) : (
        <Practice settings={settings} position={position} setPosition={setPosition} controls={controls} />
      )}
      </div>
    </Shell>
  );
}
