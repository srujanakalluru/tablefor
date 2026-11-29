// Each meal has the hours of the day it is usually eaten, as [from, to].
export const MEALS = [
  { id: 'brunch', label: 'Brunch', icon: 'brunch', hours: [10, 13] },
  { id: 'lunch', label: 'Lunch', icon: 'lunch', hours: [12, 15.5] },
  { id: 'dinner', label: 'Dinner', icon: 'dinner', hours: [19, 22.5] },
  { id: 'snacks', label: 'Snacks & chai', icon: 'snacks', hours: [16, 19] },
];

export const COMPANY = [
  { id: 'date', label: 'Date', icon: 'date' },
  { id: 'small-family', label: 'Small table', icon: 'small-table' },
  { id: 'big-family', label: 'Big table', icon: 'big-table' },
  { id: 'friends', label: 'Friends', icon: 'friends' },
  { id: 'work', label: 'Work', icon: 'work' },
];

export const VIBES = [
  { id: 'quiet', label: 'Quiet' },
  { id: 'balanced', label: 'Easygoing' },
  { id: 'lively', label: 'Lively' },
];

export const DISTANCES = [
  { km: 3, label: 'Within 3 km' },
  { km: 5, label: 'Within 5 km' },
  { km: 10, label: 'Within 10 km' },
  { km: 0, label: 'Anywhere' },
];

export const CUISINES = [
  'North Indian',
  'South Indian',
  'Continental',
  'Pan-Asian',
  'Italian',
  'Café & bakery',
];

export const MUSTS = [
  { id: 'bar', label: 'Serves drinks' },
];

// Choosing who is coming pre-selects these. Everything stays editable.
export const PRESETS = {
  date: { vibe: 'quiet', musts: [] },
  'small-family': { vibe: 'quiet', musts: [] },
  'big-family': { vibe: 'balanced', musts: [] },
  friends: { vibe: 'lively', musts: [] },
  work: { vibe: 'balanced', musts: [] },
};

// Whole-country view for the map when the device location is unavailable.
export const FALLBACK_MAP_VIEW = { lat: 22.5, lng: 79, zoom: 5 };
