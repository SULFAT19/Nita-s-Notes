import { formatRelativeDay } from '../lib/format';
import { RATING_MAP, type NoteEntry } from '../types/notes';

interface NoteCardProps {
  note: NoteEntry;
  onOpen: (note: NoteEntry) => void;
}

export function NoteCard({ note, onOpen }: NoteCardProps) {
  const ratingMeta = RATING_MAP[note.rating] || RATING_MAP[3];
  const emoji = note.ratingEmoji || ratingMeta.emoji;
  const label = note.ratingLabel || ratingMeta.label;
  const totalComments = (note.comment ? 1 : 0) + (note.comments?.length || 0);

  return (
    <article>
      <button
        type="button"
        onClick={() => onOpen(note)}
        className="group w-full text-left rounded-2xl border border-[#E8E2F0] bg-white p-6 sm:p-7 hover:border-[#C4B5FD] hover:bg-[#FEFDFF] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] cursor-pointer"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#847899]">
              <span className="tabular-nums">{formatRelativeDay(note.createdAt)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#5B506E]">{label}</span>
              {totalComments > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {totalComments} {totalComments === 1 ? 'comment' : 'comments'}
                  </span>
                </>
              )}
            </div>

            <h3 className="mt-2 font-display text-xl sm:text-[22px] font-medium leading-snug tracking-tight text-[#1E1630] group-hover:text-[#6D28D9] transition-colors">
              {note.title}
            </h3>
          </div>

          <span
            className="text-2xl leading-none shrink-0 mt-0.5 select-none"
            role="img"
            aria-label={`Rated ${label}`}
            title={`Rated ${label}`}
          >
            {emoji}
          </span>
        </div>

        <p className="mt-3 text-[15px] leading-relaxed text-[#5B506E] line-clamp-3 whitespace-pre-line">
          {note.content}
        </p>

        {note.comment && (
          <div className="mt-4 pt-3.5 border-t border-[#F0EBF6] text-xs leading-relaxed text-[#6E6282] line-clamp-2">
            <span className="font-medium text-[#5B506E]">Comment: </span>
            {note.comment}
          </div>
        )}
      </button>
    </article>
  );
}
