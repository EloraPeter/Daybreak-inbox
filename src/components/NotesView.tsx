import { useEffect, useMemo, useState } from 'react';
import { Pin, Plus, Search, Trash2 } from 'lucide-react';
import { NoteCategory, WorkspaceNote } from '../types/workspace';

interface NotesViewProps {
  notes: WorkspaceNote[];
  onCreateNote: (input: {
    title: string;
    content: string;
    category: NoteCategory;
    pinned?: boolean;
  }) => Promise<string>;
  onUpdateNote: (
    noteId: string,
    patch: { title: string; content: string; category: NoteCategory; pinned: boolean }
  ) => Promise<void>;
  onRequestDeleteNote: (note: WorkspaceNote) => void;
}

const CATEGORIES: NoteCategory[] = ['Work', 'Meeting', 'Personal', 'Idea'];

export function NotesView({
  notes,
  onCreateNote,
  onUpdateNote,
  onRequestDeleteNote,
}: NotesViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | NoteCategory>('All');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftCategory, setDraftCategory] = useState<NoteCategory>('Work');
  const [draftPinned, setDraftPinned] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...notes]
      .filter((n) => {
        if (categoryFilter !== 'All' && n.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAtMs - a.updatedAtMs;
      });
  }, [notes, search, categoryFilter]);

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedId) ?? null,
    [notes, selectedId]
  );

  useEffect(() => {
    if (filteredNotes.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !filteredNotes.some((n) => n.id === selectedId)) {
      setSelectedId(filteredNotes[0].id);
    }
  }, [filteredNotes, selectedId]);

  useEffect(() => {
    if (!selectedNote) {
      setDraftTitle('');
      setDraftContent('');
      setDraftCategory('Work');
      setDraftPinned(false);
      return;
    }
    setDraftTitle(selectedNote.title);
    setDraftContent(selectedNote.content);
    setDraftCategory(selectedNote.category);
    setDraftPinned(selectedNote.pinned);
  }, [selectedNote?.id, selectedNote?.updatedAtMs]);

  const handleCreateBlank = async () => {
    setIsSaving(true);
    try {
      const id = await onCreateNote({
        title: 'New Note',
        content: '',
        category: categoryFilter === 'All' ? 'Work' : categoryFilter,
        pinned: false,
      });
      setSelectedId(id);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedNote) return;
    setIsSaving(true);
    try {
      await onUpdateNote(selectedNote.id, {
        title: draftTitle,
        content: draftContent,
        category: draftCategory,
        pinned: draftPinned,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePin = async () => {
    if (!selectedNote) return;
    const nextPin = !draftPinned;
    setDraftPinned(nextPin);
    await onUpdateNote(selectedNote.id, {
      title: draftTitle || selectedNote.title,
      content: draftContent,
      category: draftCategory,
      pinned: nextPin,
    });
  };

  const isDirty =
    selectedNote !== null &&
    (draftTitle !== selectedNote.title ||
      draftContent !== selectedNote.content ||
      draftCategory !== selectedNote.category ||
      draftPinned !== selectedNote.pinned);

  return (
    <div className="grid h-full grid-cols-1 bg-white lg:grid-cols-[340px_1fr]">
      {/* Notes sidebar list */}
      <aside className="flex flex-col border-b border-slate-200 bg-slate-50/50 lg:border-b-0 lg:border-r">
        <div className="border-b border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Notes</h2>
            <button
              type="button"
              onClick={handleCreateBlank}
              disabled={isSaving}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New Note</span>
            </button>
          </div>

          <div className="relative mt-3">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1">
            {(['All', ...CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  categoryFilter === cat
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {filteredNotes.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-slate-500">
              No notes found. Create one above to keep meeting thoughts and ideas organized.
            </div>
          ) : (
            filteredNotes.map((note) => {
              const active = note.id === selectedId;
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => setSelectedId(note.id)}
                  className={`w-full px-4 py-3 text-left transition-colors ${
                    active ? 'bg-blue-50/70' : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">
                      {note.title}
                    </span>
                    {note.pinned && (
                      <Pin className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-label="Pinned" />
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500">
                    {note.content || 'Empty note'}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500">
                    <span>{note.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(note.updatedAtMs).toLocaleDateString([], {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Note editor */}
      <section className="flex flex-col bg-white">
        {!selectedNote ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
            <h3 className="text-base font-semibold text-slate-900">Select or create a note</h3>
            <p className="mt-1 max-w-sm text-xs text-slate-500">
              Notes are saved privately to your account so your meeting takeaways and drafts are
              ready across sessions.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSave} className="flex h-full flex-col">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-3.5">
              <div className="flex items-center gap-2">
                <select
                  value={draftCategory}
                  onChange={(e) => setDraftCategory(e.target.value as NoteCategory)}
                  aria-label="Note category"
                  className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={handleTogglePin}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                    draftPinned
                      ? 'border-blue-200 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{draftPinned ? 'Pinned' : 'Pin'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRequestDeleteNote(selectedNote)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </button>

                <button
                  type="submit"
                  disabled={!isDirty || isSaving}
                  className="min-h-[32px] rounded-md bg-blue-600 px-3.5 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {isSaving ? 'Saving...' : isDirty ? 'Save Changes' : 'Saved'}
                </button>
              </div>
            </div>

            <div className="flex flex-1 flex-col px-6 py-5">
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="Note title..."
                className="border-0 bg-transparent text-xl font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              <textarea
                value={draftContent}
                onChange={(e) => setDraftContent(e.target.value)}
                placeholder="Write meeting notes, ideas, or follow-up points..."
                className="mt-4 flex-1 resize-none border-0 bg-transparent text-[15px] leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none"
              />
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
