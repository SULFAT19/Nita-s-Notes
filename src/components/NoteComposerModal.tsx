import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { RATING_OPTIONS, type NoteEntry, type RatingValue } from '../types/notes';

interface NoteComposerModalProps {
  open: boolean;
  editingNote: NoteEntry | null;
  onClose: () => void;
  onSave: (input: {
    title: string;
    content: string;
    rating: RatingValue;
    comment: string;
  }) => Promise<void>;
}

export function NoteComposerModal({
  open,
  editingNote,
  onClose,
  onSave,
}: NoteComposerModalProps) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [rating, setRating] = useState<RatingValue>(4);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingNote) {
      setTitle(editingNote.title);
      setContent(editingNote.content);
      setRating(editingNote.rating);
      setComment(editingNote.comment || '');
    } else {
      setTitle('');
      setContent('');
      setRating(4);
      setComment('');
    }
    setError('');
  }, [open, editingNote]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isSaving) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isSaving, onClose]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please add a title for your note.');
      return;
    }
    if (!content.trim()) {
      setError('Please write something in your note.');
      return;
    }

    setError('');
    setIsSaving(true);
    try {
      await onSave({
        title: title.trim(),
        content: content.trim(),
        rating,
        comment: comment.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save note.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#1E1630]/35 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="note-composer-title"
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E8E2F0] bg-white">
        <div className="flex items-center justify-between px-6 sm:px-8 py-5 border-b border-[#EFEAF5]">
          <h2
            id="note-composer-title"
            className="font-display text-2xl font-medium tracking-tight text-[#1E1630]"
          >
            {editingNote ? 'Edit Note' : 'New Note'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close"
            className="h-9 w-9 rounded-lg flex items-center justify-center text-[#847899] hover:text-[#1E1630] hover:bg-[#F4F1F8] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-6">
          <div>
            <label
              htmlFor="note-title"
              className="block text-sm font-medium text-[#1E1630] mb-2"
            >
              Title
            </label>
            <input
              id="note-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Give this moment or thought a title"
              maxLength={200}
              autoFocus
              className="w-full h-11 px-3.5 rounded-xl border border-[#E8E2F0] bg-[#FAF9FC] text-[15px] text-[#1E1630] placeholder:text-[#9A8FB0] focus:bg-white focus:border-[#6D28D9] focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/15 transition-all"
            />
          </div>

          <div>
            <span className="block text-sm font-medium text-[#1E1630] mb-2.5">
              How do you rate this?
            </span>
            <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="Emoji rating">
              {RATING_OPTIONS.slice()
                .sort((a, b) => a.value - b.value)
                .map((option) => {
                  const selected = rating === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setRating(option.value)}
                      className={`flex flex-col items-center justify-center gap-1.5 py-3 px-1.5 rounded-xl border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] cursor-pointer ${
                        selected
                          ? 'border-[#6D28D9] bg-[#F2ECFC] text-[#4C1D95]'
                          : 'border-[#E8E2F0] bg-white text-[#5B506E] hover:border-[#C4B5FD] hover:bg-[#FAF8FD]'
                      }`}
                    >
                      <span className="text-2xl leading-none select-none">{option.emoji}</span>
                      <span className="text-[11px] font-medium whitespace-nowrap">
                        {option.shortLabel}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>

          <div>
            <label
              htmlFor="note-content"
              className="block text-sm font-medium text-[#1E1630] mb-2"
            >
              Note
            </label>
            <textarea
              id="note-content"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write freely about your day, idea, or memory…"
              rows={5}
              maxLength={15000}
              className="w-full p-3.5 rounded-xl border border-[#E8E2F0] bg-[#FAF9FC] text-[15px] leading-relaxed text-[#1E1630] placeholder:text-[#9A8FB0] focus:bg-white focus:border-[#6D28D9] focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/15 transition-all resize-y"
            />
          </div>

          <div>
            <label
              htmlFor="note-comment"
              className="block text-sm font-medium text-[#1E1630] mb-2"
            >
              Comment <span className="font-normal text-[#847899]">(optional)</span>
            </label>
            <textarea
              id="note-comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Add a short reflection, takeaway, or personal comment"
              rows={2}
              maxLength={4000}
              className="w-full p-3.5 rounded-xl border border-[#E8E2F0] bg-[#FAF9FC] text-sm leading-relaxed text-[#1E1630] placeholder:text-[#9A8FB0] focus:bg-white focus:border-[#6D28D9] focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/15 transition-all resize-y"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-[#B91C1C]">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-[#EFEAF5]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="h-10 px-4 rounded-lg text-sm font-medium text-[#5B506E] hover:text-[#1E1630] hover:bg-[#F4F1F8] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="h-10 px-5 rounded-lg bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-50 text-white text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] focus-visible:ring-offset-2 cursor-pointer"
            >
              {isSaving ? 'Saving…' : editingNote ? 'Save Changes' : 'Save Note'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
