import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Send, Trash2, X } from 'lucide-react';
import { formatDateTime, formatFullDate } from '../lib/format';
import { RATING_MAP, type NoteEntry } from '../types/notes';

interface NoteDetailModalProps {
  note: NoteEntry | null;
  onClose: () => void;
  onEdit: (note: NoteEntry) => void;
  onDelete: (id: string) => Promise<void>;
  onAddComment: (noteId: string, text: string) => Promise<void>;
  onDeleteComment: (noteId: string, commentId: string) => Promise<void>;
}

export function NoteDetailModal({
  note,
  onClose,
  onEdit,
  onDelete,
  onAddComment,
  onDeleteComment,
}: NoteDetailModalProps) {
  const [newComment, setNewComment] = useState('');
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setNewComment('');
    setConfirmDelete(false);
    setError('');
  }, [note?.id]);

  useEffect(() => {
    if (!note) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isDeleting) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [note, isDeleting, onClose]);

  if (!note) return null;

  const ratingMeta = RATING_MAP[note.rating] || RATING_MAP[3];
  const emoji = note.ratingEmoji || ratingMeta.emoji;
  const label = note.ratingLabel || ratingMeta.label;
  const comments = note.comments || [];

  async function handleCommentSubmit(e: FormEvent) {
    e.preventDefault();
    if (!note || !newComment.trim()) return;
    setError('');
    setIsPostingComment(true);
    try {
      await onAddComment(note.id, newComment.trim());
      setNewComment('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save comment.');
    } finally {
      setIsPostingComment(false);
    }
  }

  async function handleConfirmDelete() {
    if (!note) return;
    setError('');
    setIsDeleting(true);
    try {
      await onDelete(note.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete note.');
      setIsDeleting(false);
    }
  }

  async function handleDeleteFollowUp(commentId: string) {
    if (!note) return;
    setError('');
    setDeletingCommentId(commentId);
    try {
      await onDeleteComment(note.id, commentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove comment.');
    } finally {
      setDeletingCommentId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#1E1630]/35 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isDeleting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="note-detail-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E8E2F0] bg-white">
        <div className="flex items-start justify-between gap-4 px-6 sm:px-8 pt-6 pb-5 border-b border-[#EFEAF5]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#847899]">
              <span className="tabular-nums">{formatFullDate(note.createdAt)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#5B506E] font-medium">
                {emoji} {label}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{ratingMeta.value} / 5</span>
            </div>
            <h2
              id="note-detail-title"
              className="mt-2 font-display text-2xl sm:text-3xl font-medium leading-tight tracking-tight text-[#1E1630]"
            >
              {note.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            aria-label="Close note"
            className="h-9 w-9 rounded-lg flex items-center justify-center text-[#847899] hover:text-[#1E1630] hover:bg-[#F4F1F8] shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>

        <div className="p-6 sm:p-8 space-y-7">
          <div className="text-[15px] sm:text-base leading-[1.75] text-[#2D2342] whitespace-pre-line">
            {note.content}
          </div>

          {note.comment && (
            <div className="rounded-xl bg-[#F4F1F8] p-5">
              <p className="text-xs font-medium text-[#6D28D9] mb-1.5">
                Primary comment
              </p>
              <p className="text-sm leading-relaxed text-[#3B2F52] whitespace-pre-line">
                {note.comment}
              </p>
            </div>
          )}

          <section className="pt-6 border-t border-[#EFEAF5]">
            <div className="flex items-baseline justify-between gap-2 mb-4">
              <h3 className="font-display text-lg font-medium text-[#1E1630]">
                Comments
              </h3>
              <span className="text-xs text-[#847899] tabular-nums">
                {comments.length} {comments.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            {comments.length > 0 && (
              <ul className="space-y-3 mb-5">
                {comments.map((item) => (
                  <li
                    key={item.id}
                    className="group rounded-xl border border-[#ECE7F4] bg-[#FAF9FC] px-4 py-3 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm leading-relaxed text-[#2D2342] whitespace-pre-line">
                        {item.text}
                      </p>
                      <p className="mt-1.5 text-[11px] text-[#847899] tabular-nums">
                        {formatDateTime(item.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteFollowUp(item.id)}
                      disabled={deletingCommentId === item.id}
                      aria-label="Delete comment"
                      className="h-8 w-8 rounded-lg flex items-center justify-center text-[#9A8FB0] hover:text-[#B91C1C] hover:bg-[#FEF2F2] shrink-0 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={handleCommentSubmit} className="flex items-end gap-2.5">
              <div className="flex-1">
                <label htmlFor="follow-up-comment" className="sr-only">
                  Add a comment
                </label>
                <textarea
                  id="follow-up-comment"
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder="Write a follow-up comment on this note…"
                  rows={2}
                  maxLength={2000}
                  className="w-full p-3 rounded-xl border border-[#E8E2F0] bg-[#FAF9FC] text-sm text-[#1E1630] placeholder:text-[#9A8FB0] focus:bg-white focus:border-[#6D28D9] focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/15 transition-all resize-none"
                />
              </div>
              <button
                type="submit"
                disabled={isPostingComment || !newComment.trim()}
                className="h-10 px-4 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-45 text-white text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" strokeWidth={2} />
                <span>{isPostingComment ? 'Adding…' : 'Add'}</span>
              </button>
            </form>
          </section>

          {error && (
            <p role="alert" className="text-sm text-[#B91C1C]">
              {error}
            </p>
          )}

          <div className="pt-5 border-t border-[#EFEAF5] flex flex-wrap items-center justify-between gap-3">
            {confirmDelete ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-sm text-[#5B506E]">
                  Delete this note from Google Sheets?
                </span>
                <button
                  type="button"
                  onClick={() => void handleConfirmDelete()}
                  disabled={isDeleting}
                  className="h-9 px-3.5 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-medium transition-colors cursor-pointer"
                >
                  {isDeleting ? 'Deleting…' : 'Confirm Delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  disabled={isDeleting}
                  className="h-9 px-3 rounded-lg text-xs font-medium text-[#5B506E] hover:bg-[#F4F1F8] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-medium text-[#847899] hover:text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                Delete
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(note);
              }}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border border-[#D7CCE7] bg-white hover:bg-[#F4F1F8] text-sm font-medium text-[#1E1630] transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
              Edit Note
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
