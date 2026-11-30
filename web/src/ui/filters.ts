import type { Entry } from '../data/packLoader';
export function filterEntries(entries: Entry[], topic: string, difficulty: string, type: string) { return entries.filter(e => (topic === 'all' || e.topic === topic) && (difficulty === 'all' || e.difficulty === difficulty) && (type === 'all' || e.type === type)); }

export const topics = ['all', 'greetings', 'travel', 'food', 'numbers', 'emergency'];
export const difficulties = ['all', 'beginner', 'intermediate'];
export const types = ['all', 'phrase', 'word'];
