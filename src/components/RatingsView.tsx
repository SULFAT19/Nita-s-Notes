import { useMemo, useState } from 'react';
import { RATING_OPTIONS, type NoteEntry, type RatingValue } from '../types/notes';
import { NoteCard } from './NoteCard';

interface RatingsViewProps {
  notes: NoteEntry[];
  onOpenNote: (note: NoteEntry) => void;
  onNewNote: () => void;
}

export function RatingsView({ notes, onOpenNote, onNewNote }: RatingsViewProps) {
  const [selectedRating, setSelectedRating] = useState<RatingValue>(5);

  const counts = useMemo(() => {
    const result: Record<RatingValue, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const note of notes) {
      if (note.rating >= 1 && note.rating <= 5) {
        result[note.rating] += 1;
      }
    }
    return result;
  }, [notes]);

  const averageRating = useMemo(() => {
    if (notes.length === 0) return null;
    const sum = notes.reduce((acc, n) => acc + n.rating, 0);
    return (sum / notes.length).toFixed(1);
  }, [notes]);

  const filtered = useMemo(
    () => notes.filter((n) => n.rating === selectedRating),
    [notes, selectedRating]
  );

  const selectedMeta =
    RATING_OPTIONS.find((opt) => opt.value === selectedRating) || RATING_OPTIONS[0];

  return (
    <div className="space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E8E2F0]">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#1E1630]">
            History by Rating
          </h1>
          <p className="mt-2 text-sm text-[#5B506E] max-w-lg leading-relaxed">
            Revisit your memories and reflections grouped by how each moment felt.
          </p>
        </div>

        <div className="flex items-baseline gap-6 text-sm">
          <div>
            <span className="text-[#847899]">Total notes</span>
            <p className="font-display text-2xl font-medium text-[#1E1630] tabular-nums">
              {notes.length}
            </p>
          </div>
          <div>
            <span className="text-[#847899]">Average mood</span>
            <p className="font-display text-2xl font-medium text-[#1E1630] tabular-nums">
              {averageRating ?? '—'}
              {averageRating && <span className="text-sm font-sans text-[#847899]"> / 5</span>}
            </p>
          </div>
        </div>
      </div>

      <section aria-label="Rating summary" className="grid grid-cols-1 sm:grid-cols-5 gap-3">
        {RATING_OPTIONS.map((option) => {
          const count = counts[option.value];
          const percent = notes.length > 0 ? Math.round((count / notes.length) * 100) : 0;
          const isSelected = selectedRating === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => setSelectedRating(option.value)}
              className={`text-left rounded-2xl border p-4 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] cursor-pointer ${
                isSelected
                  ? 'border-[#6D28D9] bg-[#F2ECFC]'
                  : 'border-[#E8E2F0] bg-white hover:border-[#C4B5FD]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-2xl leading-none select-none">{option.emoji}</span>
                <span className="text-lg font-semibold text-[#1E1630] tabular-nums">
                  {count}
                </span>
              </div>
              <p className="mt-3 text-sm font-medium text-[#1E1630]">{option.label}</p>
              <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#E8E2F0] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#6D28D9] transition-all duration-200"
                  style={{ width: `${percent}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs text-[#847899] tabular-nums">{percent}% of notes</p>
            </button>
          );
        })}
      </section>

      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-2xl font-medium text-[#1E1630]">
            {selectedMeta.emoji} {selectedMeta.label} notes
          </h2>
          <span className="text-xs text-[#847899] tabular-nums">
            {filtered.length} {filtered.length === 1 ? 'note' : 'notes'}
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D7CCE7] bg-white/70 px-6 py-14 text-center">
            <p className="text-3xl mb-3 select-none">{selectedMeta.emoji}</p>
            <p className="font-display text-xl text-[#1E1630]">
              No {selectedMeta.label.toLowerCase()} notes yet
            </p>
            <p className="mt-1.5 text-sm text-[#5B506E] max-w-sm mx-auto">
              {selectedMeta.description}
            </p>
            <button
              type="button"
              onClick={onNewNote}
              className="mt-5 h-10 px-4 rounded-lg bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-sm font-medium transition-colors cursor-pointer"
            >
              Write a Note
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filtered.map((note) => (
              <NoteCard key={note.id} note={note} onOpen={onOpenNote} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
