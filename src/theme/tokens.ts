/**
 * Kharcha design tokens.
 *
 * Five theme families, each with a light and a dark variant designed
 * separately rather than inverted (ten palettes in all; see themes.ts for the
 * families' names, typography and shape). Every palette defines the same
 * semantic roles: surfaces, ink, rules, interaction, money flows, navigation,
 * charts, illustration colours and the money-stack material.
 *
 * Components never use raw hex.
 * Contrast of every text role against `paper`, `raised` and `sunk` is checked
 * in src/theme/__tests__/tokens.test.ts for the Editorial pair (WCAG AA: 4.5:1
 * text, 3:1 large/UI); the other variants were checked to the same bar.
 */

export type SchemeName =
  | 'ivory'
  | 'graphite'
  | 'porcelain'
  | 'midnight'
  | 'sage'
  | 'forest'
  | 'sandstone'
  | 'ember'
  | 'arctic'
  | 'navy'
  | 'day'
  | 'night';

export interface Palette {
  /** Screen background. */
  paper: string;
  /** Bars, sheets, inputs at rest. */
  raised: string;
  /** Pressed rows, inset fields. */
  sunk: string;
  ink: string;
  inkSoft: string;
  inkMuted: string;
  rule: string;
  ruleStrong: string;
  accent: string;
  onAccent: string;
  accentTint: string;
  /** Selected option background (chips, pickers, theme cards). */
  selected: string;
  /** Money in. */
  income: string;
  /** Moves between the user's own accounts. Never spending. */
  transfer: string;
  transferTint: string;
  /** Needs the user's attention. */
  review: string;
  reviewTint: string;
  danger: string;
  dangerTint: string;
  focus: string;
  scrim: string;
  /** Bottom navigation. */
  navBar: string;
  navActive: string;
  navInactive: string;
  navIndicator: string;
  /** Charts: bar tracks and gridlines. */
  chartTrack: string;
  chartGrid: string;
  /** Illustrations: paper objects, linework, secondary fill, the one accent, coins, ground shadow. */
  artPaper: string;
  artLine: string;
  artFill: string;
  artAccent: string;
  artMetal: string;
  artShadow: string;
  /** Money-stack material and its 3D lighting. */
  noteLight: string;
  noteShadow: string;
  noteEdge: string;
  floor: string;
}

export const palettes: Record<SchemeName, Palette> = {
  // -- Kharcha (the app's theme): cool grey cards, one blue, sans ---------------
  // Text roles meet 4.5:1 on paper, raised and sunk in both modes, except the
  // dark accent (4.1 on raised; white on it 4.3), a compromise so one blue
  // works both as text on dark cards and as a button fill under white text.
  day: {
    paper: '#F4F6FA',
    raised: '#FFFFFF',
    sunk: '#E9EDF3',
    ink: '#0E1116',
    inkSoft: '#414854',
    inkMuted: '#5E6573',
    rule: '#E1E5EC',
    ruleStrong: '#7E8797',
    accent: '#2563EB',
    onAccent: '#FFFFFF',
    accentTint: '#DCE7FD',
    selected: '#E3ECFD',
    income: '#087A52',
    transfer: '#5B4FD6',
    transferTint: '#E7E5FB',
    review: '#9A5700',
    reviewTint: '#FDF0DC',
    danger: '#C8233A',
    dangerTint: '#FCE4E7',
    focus: '#0E1116',
    scrim: 'rgba(10,12,16,0.45)',
    navBar: '#FFFFFF',
    navActive: '#2563EB',
    navInactive: '#5E6573',
    navIndicator: '#2563EB',
    chartTrack: '#E6EAF1',
    chartGrid: '#E1E5EC',
    artPaper: '#FFFFFF',
    artLine: '#1E293B',
    artFill: '#DCE7FD',
    artAccent: '#2563EB',
    artMetal: '#B8894A',
    artShadow: '#0F172A',
    noteLight: '#FFFFFF',
    noteShadow: '#0F172A',
    noteEdge: '#E2E8F0',
    floor: '#E6EAF1',
  },
  night: {
    paper: '#0B0C0F',
    raised: '#16181D',
    sunk: '#1E2127',
    ink: '#F3F4F6',
    inkSoft: '#C1C5CD',
    inkMuted: '#8D93A0',
    rule: '#262930',
    ruleStrong: '#666C7A',
    accent: '#3374EE',
    onAccent: '#FFFFFF',
    accentTint: '#16264A',
    selected: '#1A2A4D',
    income: '#34C48B',
    transfer: '#A39BF7',
    transferTint: '#221F3D',
    review: '#F2B248',
    reviewTint: '#33270F',
    danger: '#FF6B7D',
    dangerTint: '#3A1720',
    focus: '#F3F4F6',
    scrim: 'rgba(0,0,0,0.6)',
    navBar: '#111317',
    navActive: '#5B93F7',
    navInactive: '#8D93A0',
    navIndicator: '#5B93F7',
    chartTrack: '#1F2229',
    chartGrid: '#262930',
    artPaper: '#1E2127',
    artLine: '#C9D2E3',
    artFill: '#1A2A4D',
    artAccent: '#5B93F7',
    artMetal: '#B8894A',
    artShadow: '#000000',
    noteLight: '#232733',
    noteShadow: '#000000',
    noteEdge: '#2C3240',
    floor: '#13151A',
  },
  // -- Editorial: warm paper, forest green, serif ---------------------------------
  ivory: {
    paper: '#F3EFE6',
    raised: '#FAF8F2',
    sunk: '#E8E3D6',
    ink: '#191B18',
    inkSoft: '#454840',
    inkMuted: '#5D6057',
    rule: '#D8D2C3',
    ruleStrong: '#7F7D6E',
    accent: '#1E5A43',
    onAccent: '#F6F3EA',
    accentTint: '#D9E6DC',
    selected: '#E3EBE2',
    income: '#1D5E62',
    transfer: '#3B4A78',
    transferTint: '#DEE2EC',
    review: '#774C0C',
    reviewTint: '#F0E2C2',
    danger: '#9B2C20',
    dangerTint: '#F2DAD4',
    focus: '#191B18',
    scrim: 'rgba(25,27,24,0.45)',
    navBar: '#FAF8F2',
    navActive: '#191B18',
    navInactive: '#5D6057',
    navIndicator: '#1E5A43',
    chartTrack: '#E2DCCD',
    chartGrid: '#D8D2C3',
    artPaper: '#FFFDF7',
    artLine: '#2B3A31',
    artFill: '#CFE0D3',
    artAccent: '#1E5A43',
    artMetal: '#B8894A',
    artShadow: '#1F2A22',
    noteLight: '#FFFDF7',
    noteShadow: '#1F2A22',
    noteEdge: '#E6E0CF',
    floor: '#E4DED0',
  },
  graphite: {
    paper: '#121413',
    raised: '#1A1D1B',
    sunk: '#0C0E0D',
    ink: '#ECE9E0',
    inkSoft: '#C0BDB2',
    inkMuted: '#939087',
    rule: '#2A2E2B',
    ruleStrong: '#6A6F69',
    accent: '#8CC7A6',
    onAccent: '#0D1F16',
    accentTint: '#1D2E25',
    selected: '#1F2A24',
    income: '#86C4C4',
    transfer: '#A1B0DA',
    transferTint: '#1F2434',
    review: '#DDAD52',
    reviewTint: '#2C2516',
    danger: '#F08174',
    dangerTint: '#3A1D1A',
    focus: '#ECE9E0',
    scrim: 'rgba(0,0,0,0.6)',
    navBar: '#1A1D1B',
    navActive: '#ECE9E0',
    navInactive: '#939087',
    navIndicator: '#8CC7A6',
    chartTrack: '#262A27',
    chartGrid: '#2A2E2B',
    artPaper: '#232724',
    artLine: '#D7D3C8',
    artFill: '#2E4A3B',
    artAccent: '#8CC7A6',
    artMetal: '#C9A266',
    artShadow: '#000000',
    noteLight: '#2A2E2B',
    noteShadow: '#000000',
    noteEdge: '#38403A',
    floor: '#1C201E',
  },

  // -- Atelier: porcelain, ink, one vermilion seal; sans, sharp corners -----------
  porcelain: {
    paper: '#F6F6F4',
    raised: '#FFFFFF',
    sunk: '#ECECE9',
    ink: '#111111',
    inkSoft: '#3E3E3C',
    inkMuted: '#5C5C59',
    rule: '#DCDCD8',
    ruleStrong: '#7C7C78',
    accent: '#111111',
    onAccent: '#F6F6F4',
    accentTint: '#E4E4E0',
    selected: '#E9E9E5',
    income: '#2D5B48',
    transfer: '#38466B',
    transferTint: '#E1E3EA',
    review: '#734E14',
    reviewTint: '#EFE5CF',
    danger: '#9A2B22',
    dangerTint: '#F1DCD8',
    focus: '#111111',
    scrim: 'rgba(17,17,17,0.45)',
    navBar: '#FFFFFF',
    navActive: '#111111',
    navInactive: '#5C5C59',
    navIndicator: '#111111',
    chartTrack: '#E6E6E2',
    chartGrid: '#DCDCD8',
    artPaper: '#FFFFFF',
    artLine: '#111111',
    artFill: '#DADAD5',
    artAccent: '#B23A2A',
    artMetal: '#9A9A94',
    artShadow: '#111111',
    noteLight: '#FFFFFF',
    noteShadow: '#111111',
    noteEdge: '#E4E4E0',
    floor: '#E8E8E5',
  },
  midnight: {
    paper: '#0F1012',
    raised: '#17181B',
    sunk: '#0A0A0C',
    ink: '#F0EFEA',
    inkSoft: '#C4C3BD',
    inkMuted: '#97968F',
    rule: '#26272B',
    ruleStrong: '#6B6C70',
    accent: '#F0EFEA',
    onAccent: '#0F1012',
    accentTint: '#25262A',
    selected: '#222327',
    income: '#8EC2AA',
    transfer: '#A4B1D6',
    transferTint: '#1E2230',
    review: '#D8AC5A',
    reviewTint: '#29231A',
    danger: '#EE8577',
    dangerTint: '#371E1B',
    focus: '#F0EFEA',
    scrim: 'rgba(0,0,0,0.6)',
    navBar: '#17181B',
    navActive: '#F0EFEA',
    navInactive: '#97968F',
    navIndicator: '#F0EFEA',
    chartTrack: '#222327',
    chartGrid: '#26272B',
    artPaper: '#1E1F23',
    artLine: '#E9E8E2',
    artFill: '#33343A',
    artAccent: '#E0705B',
    artMetal: '#8E8E88',
    artShadow: '#000000',
    noteLight: '#232428',
    noteShadow: '#000000',
    noteEdge: '#34353A',
    floor: '#1A1B1E',
  },

  // -- Botanical: sage, linen, moss; serif, soft corners ---------------------------
  sage: {
    paper: '#EEF0E7',
    raised: '#F7F8F2',
    sunk: '#E2E6D9',
    ink: '#1B231C',
    inkSoft: '#414C41',
    inkMuted: '#56625A',
    rule: '#D3D9C8',
    ruleStrong: '#76816F',
    accent: '#3D662D',
    onAccent: '#F4F6EE',
    accentTint: '#DCE6D0',
    selected: '#E1E9D7',
    income: '#225E50',
    transfer: '#3E4F7A',
    transferTint: '#DFE3EA',
    review: '#754D10',
    reviewTint: '#EFE3C6',
    danger: '#9A3123',
    dangerTint: '#F1DBD3',
    focus: '#1B231C',
    scrim: 'rgba(27,35,28,0.45)',
    navBar: '#F7F8F2',
    navActive: '#1B231C',
    navInactive: '#56625A',
    navIndicator: '#3D662D',
    chartTrack: '#DCE2D1',
    chartGrid: '#D3D9C8',
    artPaper: '#FBFCF7',
    artLine: '#28362A',
    artFill: '#C9DABB',
    artAccent: '#5E8A43',
    artMetal: '#B08A4E',
    artShadow: '#1F2B1F',
    noteLight: '#FBFCF7',
    noteShadow: '#1F2B1F',
    noteEdge: '#DDE3D2',
    floor: '#E0E5D6',
  },
  forest: {
    paper: '#0F1611',
    raised: '#162019',
    sunk: '#0A100C',
    ink: '#E6ECDF',
    inkSoft: '#BAC4B2',
    inkMuted: '#8D9886',
    rule: '#243026',
    ruleStrong: '#627062',
    accent: '#A6CB86',
    onAccent: '#132011',
    accentTint: '#1F3020',
    selected: '#1C2A1E',
    income: '#86C4B0',
    transfer: '#A3B1D8',
    transferTint: '#1C2333',
    review: '#D9B05E',
    reviewTint: '#2A2617',
    danger: '#EE8A78',
    dangerTint: '#381F1A',
    focus: '#E6ECDF',
    scrim: 'rgba(0,0,0,0.6)',
    navBar: '#162019',
    navActive: '#E6ECDF',
    navInactive: '#8D9886',
    navIndicator: '#A6CB86',
    chartTrack: '#1F2A21',
    chartGrid: '#243026',
    artPaper: '#1C271F',
    artLine: '#D9E3CF',
    artFill: '#2C4630',
    artAccent: '#A6CB86',
    artMetal: '#C6A466',
    artShadow: '#000000',
    noteLight: '#1F2B22',
    noteShadow: '#000000',
    noteEdge: '#2F3E32',
    floor: '#18221B',
  },

  // -- Terracotta: sandstone, fired clay; serif, tactile corners -------------------
  sandstone: {
    paper: '#F1E7DA',
    raised: '#F9F3EA',
    sunk: '#E6D9C8',
    ink: '#2A1C15',
    inkSoft: '#56443A',
    inkMuted: '#6A574C',
    rule: '#DCCCB8',
    ruleStrong: '#8A7562',
    accent: '#963A1D',
    onAccent: '#FBF3EA',
    accentTint: '#F0D6C8',
    selected: '#EDDCCB',
    income: '#2C5A44',
    transfer: '#3E4A73',
    transferTint: '#E2E0E6',
    review: '#744A0B',
    reviewTint: '#F1DFBF',
    danger: '#8E1F2C',
    dangerTint: '#F1D5D5',
    focus: '#2A1C15',
    scrim: 'rgba(42,28,21,0.45)',
    navBar: '#F9F3EA',
    navActive: '#2A1C15',
    navInactive: '#6A574C',
    navIndicator: '#963A1D',
    chartTrack: '#E4D6C3',
    chartGrid: '#DCCCB8',
    artPaper: '#FFF9F1',
    artLine: '#3A271C',
    artFill: '#E3B79A',
    artAccent: '#963A1D',
    artMetal: '#B5803E',
    artShadow: '#2A1C15',
    noteLight: '#FFF9F1',
    noteShadow: '#2A1C15',
    noteEdge: '#E9DAC6',
    floor: '#E6D8C5',
  },
  ember: {
    paper: '#18110E',
    raised: '#211814',
    sunk: '#110B09',
    ink: '#F2E6DA',
    inkSoft: '#CDBBAC',
    inkMuted: '#A08D7F',
    rule: '#34261F',
    ruleStrong: '#7A665A',
    accent: '#EE8F5F',
    onAccent: '#24110A',
    accentTint: '#3A2219',
    selected: '#2E201A',
    income: '#8FC3A5',
    transfer: '#A7B0D6',
    transferTint: '#22222F',
    review: '#E0B055',
    reviewTint: '#2E2416',
    danger: '#F08080',
    dangerTint: '#3A1C1C',
    focus: '#F2E6DA',
    scrim: 'rgba(0,0,0,0.6)',
    navBar: '#211814',
    navActive: '#F2E6DA',
    navInactive: '#A08D7F',
    navIndicator: '#EE8F5F',
    chartTrack: '#2E221C',
    chartGrid: '#34261F',
    artPaper: '#2A1F1A',
    artLine: '#EAD9C9',
    artFill: '#5A3424',
    artAccent: '#EE8F5F',
    artMetal: '#D09A55',
    artShadow: '#000000',
    noteLight: '#2C211C',
    noteShadow: '#000000',
    noteEdge: '#3D2E26',
    floor: '#221914',
  },

  // -- Modernist: arctic white, cobalt, navy; sans, crisp ---------------------------
  arctic: {
    paper: '#F7F9FB',
    raised: '#FFFFFF',
    sunk: '#EBEFF3',
    ink: '#0A1020',
    inkSoft: '#334155',
    inkMuted: '#4F5B6E',
    rule: '#D7DEE6',
    ruleStrong: '#6F7C8E',
    accent: '#1D4ED8',
    onAccent: '#FFFFFF',
    accentTint: '#DCE5FA',
    selected: '#E6ECF8',
    income: '#0F6B4E',
    transfer: '#3A4F7A',
    transferTint: '#E0E6F0',
    review: '#874A00',
    reviewTint: '#FBE7CC',
    danger: '#B42318',
    dangerTint: '#FBE0DD',
    focus: '#0A1020',
    scrim: 'rgba(10,16,32,0.45)',
    navBar: '#FFFFFF',
    navActive: '#0A1020',
    navInactive: '#4F5B6E',
    navIndicator: '#1D4ED8',
    chartTrack: '#E3E8EE',
    chartGrid: '#D7DEE6',
    artPaper: '#FFFFFF',
    artLine: '#0A1020',
    artFill: '#C9D7F5',
    artAccent: '#1D4ED8',
    artMetal: '#A3AEBD',
    artShadow: '#0A1020',
    noteLight: '#FFFFFF',
    noteShadow: '#0A1020',
    noteEdge: '#E3E8EF',
    floor: '#E9EEF3',
  },
  navy: {
    paper: '#0A1324',
    raised: '#101C33',
    sunk: '#060D1A',
    ink: '#EEF2F8',
    inkSoft: '#C1CADA',
    inkMuted: '#91A0B8',
    rule: '#1E2C45',
    ruleStrong: '#5D6E8C',
    accent: '#7AA2FF',
    onAccent: '#08122A',
    accentTint: '#16274A',
    selected: '#14223D',
    income: '#6FD1A6',
    transfer: '#B3BEE0',
    transferTint: '#1A2540',
    review: '#F0B44C',
    reviewTint: '#2B2416',
    danger: '#FF8A80',
    dangerTint: '#3A1C22',
    focus: '#EEF2F8',
    scrim: 'rgba(0,0,0,0.6)',
    navBar: '#101C33',
    navActive: '#EEF2F8',
    navInactive: '#91A0B8',
    navIndicator: '#7AA2FF',
    chartTrack: '#1A2740',
    chartGrid: '#1E2C45',
    artPaper: '#13203A',
    artLine: '#E3E9F4',
    artFill: '#22396B',
    artAccent: '#7AA2FF',
    artMetal: '#9FB0CA',
    artShadow: '#000000',
    noteLight: '#16233D',
    noteShadow: '#000000',
    noteEdge: '#233352',
    floor: '#0F1A2E',
  },
};

/** 4-pt base grid. */
export const space = {
  hair: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

/**
 * Fallback radii. Each theme family sets its own control and card radius
 * (themes.ts `look.radius`); these are used where shape is not themed.
 */
export const radius = {
  none: 0,
  sm: 4,
  md: 8,
  /** Only for chips and the stack-view toggle. */
  pill: 999,
} as const;

/** Elevation is tonal plus a soft offset shadow; never a zero-offset glow. */
export const elevation = {
  flat: { shadowOpacity: 0, elevation: 0 },
  low: { shadowOffset: { width: 0, height: 1 }, shadowRadius: 3, shadowOpacity: 0.08, elevation: 1 },
  bar: { shadowOffset: { width: 0, height: -1 }, shadowRadius: 6, shadowOpacity: 0.06, elevation: 6 },
  sheet: { shadowOffset: { width: 0, height: -4 }, shadowRadius: 18, shadowOpacity: 0.16, elevation: 16 },
} as const;

/** Durations follow distance and consequence. Exits are faster than entrances. */
export const motion = {
  instant: 0,
  /** Finger down: the press must answer inside one or two frames' worth of perception. */
  press: 90,
  feedback: 120,
  state: 220,
  /** Theme change wash. */
  screen: 180,
  layout: 360,
  /** Money stacks rising or resizing. */
  stack: 600,
  focal: 680,
  /** cubic-bezier(0.16, 1, 0.3, 1): confident deceleration, no bounce. */
  easeOut: [0.16, 1, 0.3, 1] as const,
  /** Settling after release: quick, no visible overshoot. */
  spring: { damping: 22, stiffness: 260, mass: 0.9 },
  /** Touch release and small toggles. */
  springSnappy: { damping: 20, stiffness: 420, mass: 0.6 },
} as const;

export const touch = {
  /** Material minimum target. */
  min: 48,
} as const;

/** Constant across themes because these colors sit directly on the same paintings. */
export const scenic = {
  shade: '#071628',
  text: '#FFFFFF',
  secondary: '#E8F0FB',
  income: '#81F0CF',
  spending: '#FFCA86',
  negative: '#FFDBD7',
  line: 'rgba(255,255,255,0.28)',
  glass: 'rgba(255,255,255,0.13)',
} as const;
