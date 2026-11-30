import { useSyncExternalStore } from 'react';

// Phones get the playback controls in a bottom bar and the filters in the top bar (sayback#21).
const query = window.matchMedia('(max-width: 639px)');
const subscribe = (cb: () => void) => { query.addEventListener('change', cb); return () => query.removeEventListener('change', cb); };
export const usePhone = () => useSyncExternalStore(subscribe, () => query.matches);
