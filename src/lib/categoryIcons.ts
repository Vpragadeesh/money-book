export interface CategoryIconDef {
  id: string;
  glyph: string;
  label: string;
}

export const CATEGORY_ICONS: CategoryIconDef[] = [
  { id: 'food', glyph: '◈', label: 'Food' },
  { id: 'transport', glyph: '▸', label: 'Transit' },
  { id: 'housing', glyph: '⌂', label: 'Home' },
  { id: 'utilities', glyph: '⚡', label: 'Power' },
  { id: 'shopping', glyph: '■', label: 'Shop' },
  { id: 'entertainment', glyph: '★', label: 'Fun' },
  { id: 'health', glyph: '+', label: 'Health' },
  { id: 'education', glyph: '▲', label: 'Learn' },
  { id: 'salary', glyph: '◆', label: 'Salary' },
  { id: 'interest', glyph: '%', label: 'Yield' },
  { id: 'coffee', glyph: '●', label: 'Cafe' },
  { id: 'other', glyph: '□', label: 'Other' },
];

export const CATEGORY_COLORS: string[] = [
  '#FF5E5B',
  '#38DBFF',
  '#FFD100',
  '#D4A5FF',
  '#C6F135',
  '#00E599',
  '#3B82F6',
  '#FF9F1C',
];

const ICON_MAP = new Map(CATEGORY_ICONS.map((item) => [item.id, item.glyph]));

export function categoryGlyph(iconId: string | null | undefined): string {
  if (!iconId) return '□';
  return ICON_MAP.get(iconId) ?? '□';
}
