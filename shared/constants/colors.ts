import { FaceIndex, FaceName } from '../types/cube';

export const FACE_NAMES: FaceName[] = ['U', 'R', 'F', 'D', 'L', 'B'];

export const FACE_INDEX: Record<FaceName, FaceIndex> = {
  U: 0,
  R: 1,
  F: 2,
  D: 3,
  L: 4,
  B: 5,
};

export const WCA_COLORS: Record<FaceIndex, string> = {
  0: '#F8FAFC', // U - White
  1: '#DC2626', // R - Red
  2: '#16A34A', // F - Green
  3: '#FACC15', // D - Yellow
  4: '#EA580C', // L - Orange
  5: '#2563EB', // B - Blue
};

export const COLOR_BLIND_PALETTE: Record<FaceIndex, string> = {
  0: '#F8FAFC', // U - White
  1: '#E11D48', // R - Crimson/Magenta-Red
  2: '#06B6D4', // F - Cyan
  3: '#FDE047', // D - High-vis Yellow
  4: '#9333EA', // L - Purple
  5: '#1D4ED8', // B - Deep Blue
};

export const HIGH_CONTRAST_PALETTE: Record<FaceIndex, string> = {
  0: '#FFFFFF',
  1: '#FF2A2A',
  2: '#00D26A',
  3: '#FFE600',
  4: '#FF7A00',
  5: '#0066FF',
};

export const FACE_LABEL_NAMES: Record<FaceIndex, string> = {
  0: 'White (U)',
  1: 'Red (R)',
  2: 'Green (F)',
  3: 'Yellow (D)',
  4: 'Orange (L)',
  5: 'Blue (B)',
};

export const MEGAMINX_COLORS: Record<number, string> = {
  0: '#F8FAFC', // U - White
  1: '#16A34A', // F - Green
  2: '#DC2626', // R - Red
  3: '#2563EB', // BR - Blue
  4: '#FACC15', // BL - Yellow
  5: '#9333EA', // L - Purple
  6: '#86EFAC', // DR - Light Green
  7: '#FCA5A5', // DBR - Pink / Light Red
  8: '#60A5FA', // B - Light Blue
  9: '#EA580C', // DBL - Orange
  10: '#FDE68A', // DL - Cream / Light Yellow
  11: '#475569', // D - Grey
};

export const MEGAMINX_FACE_NAMES = [
  'U',
  'F',
  'R',
  'BR',
  'BL',
  'L',
  'DR',
  'DBR',
  'B',
  'DBL',
  'DL',
  'D',
] as const;

export const MEGAMINX_FACE_INDEX: Record<string, number> = {
  U: 0,
  F: 1,
  R: 2,
  BR: 3,
  BL: 4,
  L: 5,
  DR: 6,
  DBR: 7,
  B: 8,
  DBL: 9,
  DL: 10,
  D: 11,
};
