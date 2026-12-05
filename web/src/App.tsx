import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ProfilePage, Shell, type ShellNavContext } from '@freeappstore/sdk/ui';
import { fas } from './fas';
import PlayedHistory from './PlayedHistory';
import Practice from './Practice';
import { loadPosition, savePosition } from './position';
import { PracticeSettings } from './PracticeSettings';
import { MyPhrases } from './MyPhrases';
import { loadPhrases, mergePhraseChanges, savePhrases } from './phraseStore';
import { loadFavorites, mergeFavoriteChanges, saveFavorites } from './favorites';
import type { Entry } from './data/packLoader';
import { usePhone } from './ui/phone';
import { loadSettings, normalizeSettings, saveSettings, type Settings } from './session';

const nav = [{ label: 'Practice', href: '/' }, { label: 'My phrases', href: '/phrases' }, { label: 'History', href: '/history' }];
const Icon = ({ children }: { children: ReactNode }) => (
  <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
const icons: Record<string, ReactNode> = {
  '/': <Icon><polygon points="6 3 20 12 6 21 6 3" /></Icon>,
  '/phrases': <Icon><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" /></Icon>,
  '/history': <Icon><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Icon>,
};
/**
 * Tabs in the top bar on every screen size; Profile is the Shell's avatar link. Phones keep the bottom for playback (sayback#21).
 * Phones show the icon only, wider screens the label too; sizes are in px so the text size preference never resizes them (sayback#35).
 */
const tabBar = ({ items, currentPath, onNavigate }: ShellNavContext) => (
  <nav aria-label="Main" className="flex items-stretch gap-[4px]">
    {items.map((item) => (
      <a key={item.href} href={item.href} aria-label={item.label} title={item.label} aria-current={currentPath.split('?')[0] === item.href ? 'page' : undefined}
        onClick={(e) => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && e.button === 0) { e.preventDefault(); onNavigate(item.href); } }}
        className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center rounded px-[4px] text-[12px] leading-[16px] text-ink focus-visible:outline-2 focus-visible:outline-accent aria-[current=page]:font-bold aria-[current=page]:text-accent">
        {icons[item.href]}<span className="hidden sm:inline" aria-hidden="true">{item.label}</span>
      </a>
    ))}
  </nav>
);
// Settings was Profile before SDK 0.21 (sayback#50): an old /profile link still opens it.
if (window.location.pathname.replace(/\/+$/, '') === '/profile') window.history.replaceState(null, '', `/settings${window.location.search}${window.location.hash}`);
const currentPath = () => window.location.pathname.replace(/\/+$/, '') || '/';

/**
 * Settings and the queue position live here, above both screens: Profile replaces Practice,
 * which stops playback as it unmounts, and the learner comes back to the same place.
 */
export default function App() {
  const [path, setPath] = useState(currentPath);
  const [settings, setSettings] = useState(loadSettings);
  // The Shell top bar slot the Practice screen renders its playback buttons into.
  const [controls, setControls] = useState<HTMLElement | null>(null);
  const [phrases, setPhrases] = useState<Entry[]>(loadPhrases);
  const [favorites, setFavorites] = useState(loadFavorites);
  // The filters and queue position: App owns them so they survive Profile and My phrases, and they are saved so the app reopens there (sayback#39).
  const [position, setPosition] = useState(loadPosition);
  const [positionSaved, setPositionSaved] = useState(true);
  // A fresh page load can prepare a shuffled starting item once; route changes keep the current item.
  const startup = useRef({ pending: true, picked: null as string | null });
  useEffect(() => { setPositionSaved(savePosition(position)); }, [position]);
  // On a phone, Practice shows the status bar under its playback bar instead.
  const phonePractice = usePhone() && path !== '/settings' && path !== '/phrases' && path !== '/history';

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

  const change = (patch: Partial<Settings>) => {
    const next = normalizeSettings({ ...loadSettings(), ...patch });
    if (!saveSettings(next)) return false;
    setSettings(next);
    return true;
  };

  const changePhrases = (next: Entry[]) => {
    const merged = mergePhraseChanges(phrases, next, loadPhrases());
    if (!merged) return 'This phrase was deleted in another tab. Copy your draft into a new phrase.';
    if (!savePhrases(merged)) return false;
    setPhrases(merged);
    return true;
  };
  const changeFavorites = (next: string[]) => {
    const merged = mergeFavoriteChanges(favorites, next, loadFavorites());
    if (!saveFavorites(merged)) return false;
    setFavorites(merged);
    return true;
  };

  return (
    <Shell app={fas} appName="Sayback" nav={nav} renderNav={tabBar} onNavigate={navigate} profileHref="/settings" headerAppearance={false} statusBar={!phonePractice} headerActions={<div ref={setControls} className="topbar-slot" />}>
      <div className={phonePractice ? "pb-28" : undefined}>
      {path === '/settings' ? (
        <ProfilePage app={fas} appName="Sayback" about="Listen to a phrase in English or Mandarin, think, and say it back. Your settings stay on this device.">
          <PracticeSettings settings={settings} phrases={phrases} onChange={change} onOpenPhrases={() => navigate('/phrases')} />
        </ProfilePage>
      ) : path === '/history' ? (
        <PlayedHistory mine={phrases} favorites={favorites} onFavoritesChange={changeFavorites} />
      ) : path === '/phrases' ? (
        <MyPhrases phrases={phrases} onChange={changePhrases} />
      ) : (
        <Practice settings={settings} mine={phrases} position={position} positionSaved={positionSaved} setPosition={setPosition} controls={controls} startup={startup} favorites={favorites} onFavoritesChange={changeFavorites} />
      )}
      </div>
    </Shell>
  );
}
