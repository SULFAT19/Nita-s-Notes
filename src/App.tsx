import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, RefreshCw, Search, X } from 'lucide-react';
import { NoteCard } from './components/NoteCard';
import { NoteComposerModal } from './components/NoteComposerModal';
import { NoteDetailModal } from './components/NoteDetailModal';
import { PasscodeGate } from './components/PasscodeGate';
import { RatingsView } from './components/RatingsView';
import { TopBar } from './components/TopBar';
import {
  ApiError,
  addNoteComment,
  createNote,
  deleteNote,
  deleteNoteComment,
  fetchNotes,
  lockApp,
  updateNote,
} from './lib/api';
import {
  RATING_OPTIONS,
  type AppView,
  type NoteEntry,
  type RatingValue,
} from './types/notes';

type RatingFilter = 'all' | RatingValue;

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<AppView>('journal');
  const [notes, setNotes] = useState<NoteEntry[]>([]);
  const [isLoadingNotes, setIsLoadingNotes] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>('all');

  const [composerOpen, setComposerOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<NoteEntry | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);

  const handleUnauthorized = useCallback(() => {
    setToken(null);
    setNotes([]);
    setActiveNoteId(null);
    setEditingNote(null);
    setComposerOpen(false);
    setSearchQuery('');
    setRatingFilter('all');
    setActiveView('journal');
  }, []);

  const loadNotesWithToken = useCallback(
    async (authToken: string) => {
      setIsLoadingNotes(true);
      setLoadError('');
      try {
        const items = await fetchNotes(authToken);
        setNotes(items);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          handleUnauthorized();
          return;
        }
        setLoadError(
          err instanceof Error ? err.message : 'Could not load notes. Please try refreshing.'
        );
      } finally {
        setIsLoadingNotes(false);
      }
    },
    [handleUnauthorized]
  );

  useEffect(() => {
    if (!token) return;
    void loadNotesWithToken(token);
  }, [token, loadNotesWithToken]);

  async function handleLock() {
    const current = token;
    handleUnauthorized();
    if (current) {
      await lockApp(current).catch(() => {});
    }
  }

  async function handleSaveNote(input: {
    title: string;
    content: string;
    rating: RatingValue;
    comment: string;
  }) {
    if (!token) return;
    try {
      if (editingNote) {
        const updated = await updateNote(token, editingNote.id, input);
        setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
      } else {
        const created = await createNote(token, input);
        setNotes((prev) => [created, ...prev]);
      }
      setEditingNote(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      throw err;
    }
  }

  async function handleDeleteNote(id: string) {
    if (!token) return;
    try {
      await deleteNote(token, id);
      setNotes((prev) => prev.filter((n) => n.id !== id));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      throw err;
    }
  }

  async function handleAddComment(noteId: string, text: string) {
    if (!token) return;
    try {
      const { comment, updatedAt } = await addNoteComment(token, noteId, text);
      setNotes((prev) =>
        prev.map((note) =>
          note.id === noteId
            ? {
                ...note,
                updatedAt,
                comments: [...(note.comments || []), comment],
              }
            : note
        )
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      throw err;
    }
  }

  async function handleDeleteComment(noteId: string, commentId: string) {
    if (!token) return;
    try {
      await deleteNoteComment(token, noteId, commentId);
      setNotes((prev) =>
        prev.map((note) =>
          note.id === noteId
            ? {
                ...note,
                comments: (note.comments || []).filter((c) => c.id !== commentId),
              }
            : note
        )
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      throw err;
    }
  }

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) || null,
    [notes, activeNoteId]
  );

  const ratingCounts = useMemo(() => {
    const counts: Record<RatingValue, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const note of notes) {
      if (note.rating >= 1 && note.rating <= 5) {
        counts[note.rating] += 1;
      }
    }
    return counts;
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return notes.filter((note) => {
      if (ratingFilter !== 'all' && note.rating !== ratingFilter) {
        return false;
      }
      if (!query) return true;
      const inTitle = note.title.toLowerCase().includes(query);
      const inContent = note.content.toLowerCase().includes(query);
      const inPrimaryComment = (note.comment || '').toLowerCase().includes(query);
      const inFollowUps = (note.comments || []).some((c) =>
        c.text.toLowerCase().includes(query)
      );
      return inTitle || inContent || inPrimaryComment || inFollowUps;
    });
  }, [notes, searchQuery, ratingFilter]);

  function openNewNoteModal() {
    setEditingNote(null);
    setComposerOpen(true);
  }

  function openEditNoteModal(note: NoteEntry) {
    setEditingNote(note);
    setComposerOpen(true);
  }

  if (!token) {
    return <PasscodeGate onUnlocked={setToken} />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9FC] text-[#1E1630]">
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        onNewNote={openNewNoteModal}
        onLock={() => void handleLock()}
      />

      <main className="flex-1 w-full max-w-5xl mx-auto px-5 sm:px-8 py-10 sm:py-12">
        {activeView === 'journal' && (
          <div className="space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E8E2F0]">
              <div>
                <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#1E1630]">
                  Your Journal
                </h1>
                <p className="mt-2 text-sm text-[#5B506E]">
                  {isLoadingNotes
                    ? 'Loading your saved notes…'
                    : `${notes.length} ${notes.length === 1 ? 'note' : 'notes'} saved`}
                </p>
              </div>

              <button
                type="button"
                onClick={() => void loadNotesWithToken(token)}
                disabled={isLoadingNotes}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#E8E2F0] bg-white hover:bg-[#F4F1F8] text-xs font-medium text-[#5B506E] hover:text-[#1E1630] self-start sm:self-auto whitespace-nowrap transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isLoadingNotes ? 'animate-spin' : ''}`}
                  strokeWidth={1.75}
                />
                Refresh
              </button>
            </div>

            <div className="space-y-4">
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[#847899] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search note history, titles, or comments…"
                  aria-label="Search note history"
                  className="w-full h-12 pl-11 pr-10 rounded-xl border border-[#E8E2F0] bg-white text-sm text-[#1E1630] placeholder:text-[#9A8FB0] focus:border-[#6D28D9] focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/15 transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="h-8 w-8 rounded-lg flex items-center justify-center text-[#847899] hover:text-[#1E1630] hover:bg-[#F4F1F8] absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    <X className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                )}
              </div>

              <div
                className="flex items-center gap-1.5 overflow-x-auto pb-1"
                role="tablist"
                aria-label="Filter notes by rating"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={ratingFilter === 'all'}
                  onClick={() => setRatingFilter('all')}
                  className={`h-9 px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    ratingFilter === 'all'
                      ? 'bg-[#6D28D9] text-white'
                      : 'bg-[#F4F1F8] text-[#5B506E] hover:bg-[#EAE3F4] hover:text-[#1E1630]'
                  }`}
                >
                  All <span className="ml-1 tabular-nums opacity-80">{notes.length}</span>
                </button>
                {RATING_OPTIONS.map((option) => {
                  const isActive = ratingFilter === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setRatingFilter(option.value)}
                      className={`h-9 px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#6D28D9] text-white'
                          : 'bg-[#F4F1F8] text-[#5B506E] hover:bg-[#EAE3F4] hover:text-[#1E1630]'
                      }`}
                    >
                      <span className="text-sm leading-none">{option.emoji}</span>
                      <span>{option.shortLabel}</span>
                      <span className="tabular-nums opacity-80">
                        {ratingCounts[option.value]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {loadError && (
              <div
                role="alert"
                className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] flex flex-wrap items-center justify-between gap-3"
              >
                <span>{loadError}</span>
                <button
                  type="button"
                  onClick={() => void loadNotesWithToken(token)}
                  className="font-medium underline underline-offset-2 whitespace-nowrap cursor-pointer"
                >
                  Try Again
                </button>
              </div>
            )}

            {isLoadingNotes ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[0, 1, 2, 3].map((slot) => (
                  <div
                    key={slot}
                    className="h-44 rounded-2xl border border-[#E8E2F0] bg-white/80 p-6 animate-pulse"
                  >
                    <div className="h-3 w-28 rounded bg-[#EFEAF5]" />
                    <div className="h-5 w-2/3 rounded bg-[#EFEAF5] mt-4" />
                    <div className="h-3 w-full rounded bg-[#F5F2F9] mt-4" />
                    <div className="h-3 w-4/5 rounded bg-[#F5F2F9] mt-2" />
                  </div>
                ))}
              </div>
            ) : notes.length === 0 ? (
              <section className="rounded-2xl border border-dashed border-[#D7CCE7] bg-white/75 px-6 py-16 sm:py-20 text-center">
                <div className="w-12 h-12 rounded-full bg-[#F2ECFC] text-[#6D28D9] flex items-center justify-center mx-auto mb-5">
                  <BookOpen className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <h2 className="font-display text-2xl font-medium text-[#1E1630]">
                  Your notebook is ready
                </h2>
                <p className="mt-2 text-sm text-[#5B506E] max-w-sm mx-auto leading-relaxed">
                  Write your first note, choose how it felt with an emoji, and add a personal comment.
                </p>
                <button
                  type="button"
                  onClick={openNewNoteModal}
                  className="mt-6 h-10 px-5 rounded-lg bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-sm font-medium transition-colors cursor-pointer"
                >
                  Write First Note
                </button>
              </section>
            ) : filteredNotes.length === 0 ? (
              <section className="rounded-2xl border border-[#E8E2F0] bg-white px-6 py-14 text-center">
                <h2 className="font-display text-2xl font-medium text-[#1E1630]">
                  No matching notes
                </h2>
                <p className="mt-2 text-sm text-[#5B506E]">
                  Try a different search word or reset your rating filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setRatingFilter('all');
                  }}
                  className="mt-5 h-9 px-4 rounded-lg border border-[#D7CCE7] bg-white hover:bg-[#F4F1F8] text-xs font-medium text-[#1E1630] transition-colors cursor-pointer"
                >
                  Reset Filters
                </button>
              </section>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredNotes.map((note) => (
                  <NoteCard
                    key={note.id}
                    note={note}
                    onOpen={(selected) => setActiveNoteId(selected.id)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {activeView === 'ratings' && (
          <RatingsView
            notes={notes}
            onOpenNote={(selected) => setActiveNoteId(selected.id)}
            onNewNote={openNewNoteModal}
          />
        )}
      </main>

      <footer className="border-t border-[#E8E2F0] mt-10">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#847899]">
          <span className="font-display text-sm text-[#5B506E]">Nita&apos;s Notes</span>
          <span>Personal journal &amp; emoji rating history</span>
        </div>
      </footer>

      <NoteComposerModal
        open={composerOpen}
        editingNote={editingNote}
        onClose={() => {
          setComposerOpen(false);
          setEditingNote(null);
        }}
        onSave={handleSaveNote}
      />

      <NoteDetailModal
        note={activeNote}
        onClose={() => setActiveNoteId(null)}
        onEdit={openEditNoteModal}
        onDelete={handleDeleteNote}
        onAddComment={handleAddComment}
        onDeleteComment={handleDeleteComment}
      />
    </div>
  );
}
