export const ALLOWED_ITEM_CATEGORIES = [
  'Study Supplies',
  'Electronics',
  'Cameras & Photography',
  'Tools & Equipment',
  'Home & Kitchen',
  'Sports & Fitness',
  'Travel Essentials',
  'Audio & Music',
  'Projectors & Presentation',
  'Other'
];

export function normalizeItemCategory(rawCategory) {
  if (typeof rawCategory !== 'string') return null;
  const trimmed = rawCategory.trim().toLowerCase();
  if (!trimmed) return null;
  return ALLOWED_ITEM_CATEGORIES.find((cat) => cat.toLowerCase() === trimmed) || null;
}
