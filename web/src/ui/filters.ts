import { DIFFICULTIES, MY_TOPIC, TYPES, loadPack, type Conversation, type Entry } from '../data/packLoader';
export function filterEntries(entries: Entry[], topic: string, difficulty: string, type: string) { return entries.filter(e => (topic === 'all' || e.topic === topic) && (difficulty === 'all' || e.difficulty === difficulty) && (type === 'all' || e.type === type)); }

const packTopics = loadPack().topics;
/** The topics of the pack, in the pack's order, with the "all" choice first and the learner's own phrases last. */
export const topics = ['all', ...packTopics.map(t => t.id), MY_TOPIC];
export const topicLabel = (id: string) => id === 'all' ? 'All' : id === MY_TOPIC ? 'My phrases' : packTopics.find(t => t.id === id)?.label ?? id;
export const difficulties = ['all', ...DIFFICULTIES];
export const types = ['all', ...TYPES];

/** What the practice screen lists: the phrase queue or the lines of one conversation (sayback#22). */
export const modes = ['phrases', 'conversations'] as const;
export type Mode = (typeof modes)[number];
export const modeLabel: Record<Mode, string> = { phrases: 'Phrases', conversations: 'Conversations' };

/** The conversations that pass the topic and difficulty filters (the type filter is for phrases). */
export function filterConversations(conversations: Conversation[], topic: string, difficulty: string) { return conversations.filter(c => (topic === 'all' || c.topic === topic) && (difficulty === 'all' || c.difficulty === difficulty)); }
