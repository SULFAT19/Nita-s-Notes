export type RatingValue = 1 | 2 | 3 | 4 | 5;

export interface RatingOption {
  value: RatingValue;
  emoji: string;
  label: string;
  shortLabel: string;
  description: string;
}

export const RATING_OPTIONS: RatingOption[] = [
  {
    value: 5,
    emoji: '🤩',
    label: 'Wonderful',
    shortLabel: 'Wonderful',
    description: 'A standout moment worth keeping close.',
  },
  {
    value: 4,
    emoji: '😊',
    label: 'Good',
    shortLabel: 'Good',
    description: 'Warm, steady, and genuinely pleasant.',
  },
  {
    value: 3,
    emoji: '😌',
    label: 'Calm',
    shortLabel: 'Calm',
    description: 'Ordinary, balanced, or quietly reflective.',
  },
  {
    value: 2,
    emoji: '😕',
    label: 'Unsettled',
    shortLabel: 'Unsettled',
    description: 'A bit off, tiring, or mildly disappointing.',
  },
  {
    value: 1,
    emoji: '😔',
    label: 'Tough',
    shortLabel: 'Tough',
    description: 'A heavy day or something difficult to sit with.',
  },
];

export const RATING_MAP: Record<RatingValue, RatingOption> = {
  1: RATING_OPTIONS[4],
  2: RATING_OPTIONS[3],
  3: RATING_OPTIONS[2],
  4: RATING_OPTIONS[1],
  5: RATING_OPTIONS[0],
};

export interface NoteComment {
  id: string;
  noteId: string;
  text: string;
  createdAt: string;
}

export interface NoteEntry {
  id: string;
  title: string;
  content: string;
  rating: RatingValue;
  ratingEmoji: string;
  ratingLabel: string;
  comment: string;
  comments: NoteComment[];
  createdAt: string;
  updatedAt: string;
}

export interface SheetStatus {
  connected: boolean;
  spreadsheetName?: string;
  noteCount?: number;
  lastError?: string;
}

export type AppView = 'journal' | 'ratings';
