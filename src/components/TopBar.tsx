import { Lock, Plus } from 'lucide-react';
import type { AppView } from '../types/notes';

interface TopBarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  onNewNote: () => void;
  onLock: () => void;
}

const NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: 'journal', label: 'Journal' },
  { id: 'ratings', label: 'By Rating' },
];

export function TopBar({ activeView, onSelectView, onNewNote, onLock }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-[#FAF9FC]/92 backdrop-blur-md border-b border-[#E8E2F0]">
      <div className="max-w-5xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4 sm:gap-8">
        <button
          type="button"
          onClick={() => onSelectView('journal')}
          className="font-display text-xl sm:text-2xl font-medium tracking-tight text-[#1E1630] hover:text-[#6D28D9] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] rounded"
        >
          Nita&apos;s Notes
        </button>

        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] rounded ${
                  isActive
                    ? 'text-[#6D28D9]'
                    : 'text-[#5B506E] hover:text-[#1E1630]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-[#6D28D9]" />
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onLock}
            className="inline-flex items-center gap-1.5 py-1 text-[#5B506E] hover:text-[#1E1630] whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] rounded"
          >
            <Lock className="w-3.5 h-3.5" strokeWidth={1.75} />
            Lock
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onLock}
            aria-label="Lock notes"
            className="md:hidden h-10 w-10 rounded-lg border border-[#E8E2F0] bg-white text-[#5B506E] hover:text-[#1E1630] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Lock className="w-4 h-4" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={onNewNote}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-[#6D28D9] hover:bg-[#5B21B6] active:scale-[0.98] text-white text-sm font-medium whitespace-nowrap shrink-0 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] focus-visible:ring-offset-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" strokeWidth={2} />
            <span>New Note</span>
          </button>
        </div>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="md:hidden border-t border-[#E8E2F0] px-5 flex items-center gap-6 overflow-x-auto"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`relative py-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive ? 'text-[#6D28D9]' : 'text-[#5B506E]'
              }`}
            >
              {item.label}
              {isActive && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#6D28D9]" />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
