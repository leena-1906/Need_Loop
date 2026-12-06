export const ITEM_CATEGORIES = [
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
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];
