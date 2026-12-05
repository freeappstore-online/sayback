import { DIFFICULTIES, MY_TOPIC, TYPES, loadPack, type Conversation, type Entry } from '../data/packLoader';
/** `types` empty is every type. */
export function filterEntries(entries: Entry[], topic: string, difficulty: string, types: string[]) { return entries.filter(e => (topic === 'all' || e.topic === topic) && (difficulty === 'all' || e.difficulty === difficulty) && (!types.length || types.includes(e.type))); }

const packTopics = loadPack().topics;
export const FAVORITES_TOPIC = 'favorites';
/** The topics of the pack, in the pack's order, with the "all" choice first and the learner's own phrases last. */
export const topics = ['all', FAVORITES_TOPIC, ...packTopics.map(t => t.id), MY_TOPIC];
export const topicLabel = (id: string) => id === 'all' ? 'All' : id === FAVORITES_TOPIC ? 'Favorites' : id === MY_TOPIC ? 'My phrases' : packTopics.find(t => t.id === id)?.label ?? id;
export const difficulties = ['all', ...DIFFICULTIES];
/** Conversations are one more type (sayback#28); any number of types can be selected together (sayback#34). */
export const CONVERSATION = 'conversation';
export const types: string[] = [...TYPES, CONVERSATION];
/** `selected` with `id` switched on or off, kept in the order of `options` so equal selections compare equal. */
export const toggleIn = (options: string[], selected: string[], id: string) => options.filter((o) => (o === id) !== selected.includes(o));
/** Whether a type selection (empty is every type) includes conversations. */
export const withTalks = (selected: string[]) => !selected.length || selected.includes(CONVERSATION);

/** The conversations that pass the topic and difficulty filters (the type filter is for phrases). */
export function filterConversations(conversations: Conversation[], topic: string, difficulty: string) { return conversations.filter(c => (topic === 'all' || c.topic === topic) && (difficulty === 'all' || c.difficulty === difficulty)); }
