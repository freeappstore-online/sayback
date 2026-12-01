import { DIFFICULTIES, MY_TOPIC, TYPES, loadPack, type Entry } from '../data/packLoader';
export function filterEntries(entries: Entry[], topic: string, difficulty: string, type: string) { return entries.filter(e => (topic === 'all' || e.topic === topic) && (difficulty === 'all' || e.difficulty === difficulty) && (type === 'all' || e.type === type)); }

const packTopics = loadPack().topics;
/** The topics of the pack, in the pack's order, with the "all" choice first and the learner's own phrases last. */
export const topics = ['all', ...packTopics.map(t => t.id), MY_TOPIC];
export const topicLabel = (id: string) => id === 'all' ? 'All' : id === MY_TOPIC ? 'My phrases' : packTopics.find(t => t.id === id)?.label ?? id;
export const difficulties = ['all', ...DIFFICULTIES];
export const types = ['all', ...TYPES];
