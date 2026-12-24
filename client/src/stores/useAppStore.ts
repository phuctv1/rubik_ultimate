import { create } from 'zustand';
import { UserPreferences, WCA_COLORS } from '../cube-engine';

export type NavPage =
  | 'dashboard'
  | 'simulator'
  | 'solver'
  | 'timer'
  | 'training'
  | 'algorithms'
  | 'statistics'
  | 'settings';

export const DEFAULT_PREFERENCES: UserPreferences = {
  defaultPuzzle: '3x3',
  theme: 'dark',
  uiMode: 'advanced',
  inspectionEnabled: true,
  inspectionSeconds: 15,
  timerDecimals: 2,
  timerFontSize: 'xl',
  autoSaveTimer: true,
  animationSpeedMs: 180,
  colorScheme: { ...WCA_COLORS },
  plasticColor: '#0f1219',
  cubeScale: 1,
  stickerGap: 0.06,
  bevelSize: 0.065,
  renderQuality: 'high',
  lightingIntensity: 1,
  bgPreset: 'obsidian',
  showMoveGuide: false,
  soundEnabled: false,
};

function readStoredString(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStoredString(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors
  }
}

function loadInitialPreferences(): UserPreferences {
  const raw = readStoredString('rubik_prefs_v2');
  if (!raw) return DEFAULT_PREFERENCES;
  try {
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      colorScheme: { ...WCA_COLORS, ...(parsed.colorScheme || {}) },
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

interface AppStoreState {
  activePage: NavPage;
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  commandPaletteOpen: boolean;
  onboardingOpen: boolean;
  toast: { id: number; message: string; type: 'info' | 'success' | 'error' } | null;
  preferences: UserPreferences;

  setActivePage: (page: NavPage) => void;
  toggleSidebar: () => void;
  setMobileNavOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setOnboardingOpen: (open: boolean) => void;
  showToast: (message: string, type?: 'info' | 'success' | 'error') => void;
  updatePreferences: (partial: Partial<UserPreferences>) => void;
  loadPreferencesFromServer: () => Promise<void>;
}

const storedPage = readStoredString('rubik_active_page') as NavPage | null;
const validPages: NavPage[] = [
  'dashboard',
  'simulator',
  'solver',
  'timer',
  'training',
  'algorithms',
  'statistics',
  'settings',
];

export const useAppStore = create<AppStoreState>((set, get) => ({
  activePage: storedPage && validPages.includes(storedPage) ? storedPage : 'simulator',
  sidebarCollapsed: readStoredString('rubik_sidebar_collapsed') === '1',
  mobileNavOpen: false,
  commandPaletteOpen: false,
  onboardingOpen: readStoredString('rubik_onboarding_done') === '1' ? false : false,
  toast: null,
  preferences: loadInitialPreferences(),

  setActivePage: (activePage) => {
    writeStoredString('rubik_active_page', activePage);
    set({ activePage, mobileNavOpen: false });
  },

  toggleSidebar: () => {
    const next = !get().sidebarCollapsed;
    writeStoredString('rubik_sidebar_collapsed', next ? '1' : '0');
    set({ sidebarCollapsed: next });
  },

  setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setOnboardingOpen: (onboardingOpen) => {
    if (!onboardingOpen) writeStoredString('rubik_onboarding_done', '1');
    set({ onboardingOpen });
  },

  showToast: (message, type = 'info') => {
    const id = Date.now();
    set({ toast: { id, message, type } });
    setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null });
    }, 2800);
  },

  updatePreferences: (partial) =>
    set((s) => {
      const next = { ...s.preferences, ...partial };
      writeStoredString('rubik_prefs_v2', JSON.stringify(next));
      return { preferences: next };
    }),

  loadPreferencesFromServer: async () => {
    try {
      const res = await fetch('/api/preferences');
      if (!res.ok) return;
      const serverPrefs = await res.json();
      if (serverPrefs && typeof serverPrefs === 'object') {
        set((s) => {
          const merged = {
            ...DEFAULT_PREFERENCES,
            ...s.preferences,
            ...serverPrefs,
            colorScheme: {
              ...WCA_COLORS,
              ...(s.preferences.colorScheme || {}),
              ...(serverPrefs.colorScheme || {}),
            },
          };
          writeStoredString('rubik_prefs_v2', JSON.stringify(merged));
          return { preferences: merged };
        });
      }
    } catch {
      // Offline fallback
    }
  },
}));
