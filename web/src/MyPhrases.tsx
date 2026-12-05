import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Modal, useToast } from '@freeappstore/sdk/ui';
import { DIFFICULTIES, TYPES, type Entry } from './data/packLoader';
import { newId, pinyinFor, toEntry, validatePhrase, type PhraseDraft, type PhraseErrors } from './phraseStore';
import { IconButton } from './ui/IconButton';
import { CheckIcon, CloseIcon, EditIcon, PlusIcon, TrashIcon } from './ui/icons';
import { pwa } from './pwa';

const empty: PhraseDraft = { en: '', zh: '', pinyin: '', type: 'phrase', difficulty: '' };

/** Add or edit one phrase. The pinyin follows the Mandarin text until the learner types in it. */
function PhraseForm({ entry, onSave, onClose }: { entry?: Entry; onSave: (e: Entry) => boolean; onClose: () => void }) {
  const [draft, setDraft] = useState<PhraseDraft>(entry ?? empty);
  const [errors, setErrors] = useState<PhraseErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const mounted = useRef(true), pending = useRef(false), busy = useRef(false);
  busy.current = saving || (['en', 'zh', 'pinyin', 'type', 'difficulty'] as const).some((key) => draft[key] !== (entry ?? empty)[key]);
  useEffect(() => {
    mounted.current = true;
    const removeGuard = pwa.addBusyGuard(() => busy.current);
    return () => { mounted.current = false; removeGuard(); };
  }, []);
  const close = () => { mounted.current = false; onClose(); };
  const typedPinyin = useRef(false);
  const latestZh = useRef(draft.zh);
  // Editing a field clears its error.
  const set = (patch: Partial<PhraseDraft>) => {
    setSaveError('');
    setDraft((d) => ({ ...d, ...patch }));
    setErrors((e) => ({ ...e, ...('en' in patch ? { en: undefined } : {}), ...('zh' in patch ? { zh: undefined } : {}) }));
  };
  const changeZh = (zh: string) => {
    set({ zh });
    latestZh.current = zh;
    if (typedPinyin.current) return;
    if (!/\p{Script=Han}/u.test(zh)) { set({ pinyin: '' }); return; }
    void pinyinFor(zh)
      .then((pinyin) => { if (mounted.current && latestZh.current === zh && !typedPinyin.current) set({ pinyin }); })
      .catch(() => { if (mounted.current && latestZh.current === zh && !typedPinyin.current) setSaveError('Could not fill in pinyin. Enter it yourself or try again.'); });
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending.current) return;
    const found = validatePhrase(draft);
    setErrors(found);
    if (found.en || found.zh) return;
    pending.current = true; setSaving(true); setSaveError('');
    try {
      const pinyin = draft.pinyin.trim() || (await pinyinFor(draft.zh));
      if (mounted.current) onSave(toEntry({ ...draft, pinyin }, entry?.id ?? newId()));
    } catch {
      if (mounted.current) setSaveError('Could not save this phrase. Check the pinyin and try again.');
    } finally {
      pending.current = false;
      if (mounted.current) setSaving(false);
    }
  };
  const error = (key: keyof PhraseErrors) => errors[key] ? <p id={`phrase-${key}-error`} className="field-error" role="alert">{errors[key]}</p> : null;
  return (
    <Modal open onClose={close} ariaLabel={entry ? 'Edit phrase' : 'Add phrase'} maxWidth={560}>
      <form className="phrase-form" onSubmit={submit} noValidate>
        <div className="row"><h2>{entry ? 'Edit phrase' : 'Add phrase'}</h2><IconButton label="Close" icon={<CloseIcon />} onClick={close} /></div>
        <label className="field">English
          <input value={draft.en} disabled={saving} onChange={(e) => set({ en: e.target.value })} lang="en" autoComplete="off" required aria-invalid={!!errors.en} aria-describedby={errors.en ? 'phrase-en-error' : undefined} />
        </label>
        {error('en')}
        <label className="field">Mandarin (characters)
          <input value={draft.zh} disabled={saving} onChange={(e) => changeZh(e.target.value)} lang="zh-Hans" autoComplete="off" required aria-invalid={!!errors.zh} aria-describedby={errors.zh ? 'phrase-zh-error' : undefined} />
        </label>
        {error('zh')}
        <label className="field">Pinyin
          <input value={draft.pinyin} disabled={saving} onChange={(e) => { typedPinyin.current = e.target.value !== ''; set({ pinyin: e.target.value }); }} lang="zh-Latn-pinyin" autoComplete="off" aria-describedby="phrase-pinyin-hint" />
        </label>
        <p id="phrase-pinyin-hint" className="hint">Filled in from the Mandarin text. Edit it if a reading is wrong.</p>
        <label className="field">Type
          <select value={draft.type} disabled={saving} onChange={(e) => set({ type: e.target.value })}>{TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select>
        </label>
        <label className="field">Difficulty (optional)
          <select value={draft.difficulty} disabled={saving} onChange={(e) => set({ difficulty: e.target.value })}><option value="">Not set</option>{DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}</select>
        </label>
        {saveError && <p className="field-error" role="alert">{saveError}</p>}
        <div className="sheet-actions"><IconButton primary type="submit" label="Save phrase" icon={<CheckIcon />} disabled={saving} /></div>
      </form>
    </Modal>
  );
}

function ConfirmDelete({ entry, onConfirm, onClose }: { entry: Entry; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} ariaLabel="Delete phrase" maxWidth={420}>
      <div className="phrase-form">
        <h2>Delete this phrase?</h2>
        <p lang="en">{entry.en}</p>
        <div className="sheet-actions row">
          <IconButton label="Keep phrase" icon={<CloseIcon />} onClick={onClose} />
          <IconButton primary label="Delete phrase" icon={<TrashIcon />} onClick={onConfirm} />
        </div>
      </div>
    </Modal>
  );
}

/** The learner's own phrases and words, kept on this device (sayback#26). */
export function MyPhrases({ phrases, onChange }: { phrases: Entry[]; onChange: (next: Entry[]) => boolean | string }) {
  const toast = useToast();
  const [editing, setEditing] = useState<Entry | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Entry | null>(null);
  const commit = (next: Entry[]) => {
    const saved = onChange(next);
    if (saved !== true) { toast.show(typeof saved === 'string' ? saved : 'Could not save on this device', { variant: 'error' }); return false; }
    return true;
  };
  const save = (entry: Entry) => {
    if (!commit(phrases.some((p) => p.id === entry.id) ? phrases.map((p) => (p.id === entry.id ? entry : p)) : [...phrases, entry])) return false;
    setEditing(null);
    return true;
  };
  return (
    <section className="my-phrases" aria-labelledby="my-phrases-heading">
      <div className="row"><h2 id="my-phrases-heading">My phrases</h2><IconButton primary label="Add phrase" icon={<PlusIcon />} onClick={() => setEditing('new')} /></div>
      <p className="hint">Your own phrases and words stay on this device. Find them under the My phrases topic in the filters. They are spoken with your browser's voice.</p>
      {phrases.length === 0 ? <p>You have not added any phrases yet.</p> : (
        <ul className="phrase-list">{phrases.map((p) => (
          <li key={p.id}>
            <div><p lang="en" className="phrase-en">{p.en}</p><p lang="zh-Hans">{p.zh}</p>{p.pinyin && <p lang="zh-Latn-pinyin" className="hint">{p.pinyin}</p>}</div>
            <span className="row"><IconButton label={`Edit ${p.en}`} icon={<EditIcon />} onClick={() => setEditing(p)} /><IconButton label={`Delete ${p.en}`} icon={<TrashIcon />} onClick={() => setDeleting(p)} /></span>
          </li>
        ))}</ul>
      )}
      {editing && <PhraseForm entry={editing === 'new' ? undefined : editing} onSave={save} onClose={() => setEditing(null)} />}
      {deleting && <ConfirmDelete entry={deleting} onClose={() => setDeleting(null)} onConfirm={() => { if (commit(phrases.filter((p) => p.id !== deleting.id))) setDeleting(null); }} />}
    </section>
  );
}
