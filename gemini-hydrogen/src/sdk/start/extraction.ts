import type {
  AppType,
  DecisionRecord,
  GapCard,
  QuestionDef,
  QuestionId,
  Sheet,
  StartPhase,
  VisualizerContext,
} from '../types';

export interface AppTypeCardMeta {
  id: AppType;
  label: string;
  group?: 'Web';
  summary: string;
  tools: string[];
}

export const APP_TYPE_CARDS: readonly AppTypeCardMeta[] = [
  {
    id: 'website',
    label: 'Website',
    group: 'Web',
    summary: 'Editorial pages, layout rhythm, and publishing flow.',
    tools: ['html', 'css', 'static-build'],
  },
  {
    id: 'webApp',
    label: 'Web app',
    group: 'Web',
    summary: 'Interactive client state, views, and data actions.',
    tools: ['react', 'xstate', 'local-state'],
  },
  {
    id: 'saas',
    label: 'SaaS',
    group: 'Web',
    summary: 'Multi-user workspaces, roles, storage, and billing.',
    tools: ['react', 'auth', 'database', 'api'],
  },
  {
    id: 'game',
    label: 'Game',
    summary: 'Play loop, controls, score state, and round flow.',
    tools: ['canvas-2d', 'game-loop', 'local-save'],
  },
  {
    id: 'threejs',
    label: 'Three.js',
    summary: '3D scene, camera rig, lighting, and spatial controls.',
    tools: ['threejs', 'webgl', 'camera-controls'],
  },
  {
    id: 'mobile',
    label: 'Mobile',
    summary: 'Touch-first flow across iOS and Android viewports.',
    tools: ['touch-ui', 'responsive', 'offline-cache'],
  },
];

export const ALIAS_TABLE = {
  types: {
    website: [
      'landing', 'blog', 'portfolio', 'marketing', 'brochure', 'editorial', 'website', 'site',
      'showcase', 'newsletter', 'docs', 'documentation', 'menu', 'event', 'wedding', 'agency',
      'gallery', 'resume', 'profile page', 'photographer', 'architectural', 'publication',
    ],
    webApp: [
      'web app', 'webapp', 'tool', 'editor', 'calculator', 'converter', 'tracker', 'bakery',
      'order', 'visualizer', 'schedule', 'scheduler', 'calendar', 'booking', 'checklist',
      'planner', 'journal', 'notes', 'flashcards', 'quiz', 'timer', 'pomodoro', 'recipe',
      'budget', 'library', 'lending', 'vet', 'visits', 'vaccinations', 'inventory', 'habit',
      'form', 'synth', 'synthesizer', 'fermentation', 'workout', 'calorie', 'meal', 'pantry',
      'garden', 'logbook', 'catalog', 'diagram',
    ],
    saas: [
      'saas', 'workspace', 'team', 'teams', 'billing', 'subscription', 'admin', 'tenant',
      'crm', 'dashboard', 'organization', 'organizations', 'role', 'roles', 'permissions',
      'invoice', 'invoicing', 'portal', 'ticket', 'ticketing', 'pipeline', 'audit', 'staff',
      'onboarding', 'multi-user', 'clinic', 'analytics', 'helpdesk',
    ],
    game: [
      'game', 'games', 'puzzle', 'arcade', 'score', 'scores', 'player', 'players', 'level',
      'levels', 'cards', 'board game', 'boardgame', 'roguelike', 'rpg', 'chess', 'trivia',
      'quest', 'quests', 'enemy', 'boss', 'platformer', 'multiplayer', 'turn-based', 'deck',
      'dice', 'dungeon', 'farming', 'pixel', 'rpgs',
    ],
    threejs: [
      '3d', 'three', 'threejs', 'three.js', 'webgl', 'shader', 'shaders', 'mesh', 'meshes',
      'scene', 'orbit', 'orbital', 'lighting', 'voxel', 'terrain', 'globe', 'earth',
      'configurator', 'showroom', 'spatial', 'gltf', 'particle', 'vr', 'xr', 'camera',
    ],
    mobile: [
      'mobile', 'ios', 'android', 'phone', 'smartphone', 'iphone', 'tap', 'gesture', 'gestures',
      'swipe', 'pwa', 'offline', 'pocket', 'commute', 'barcode', 'camera scan', 'field app',
      'thumb', 'flashcard', 'streak', 'streaks', 'react native', 'flutter',
    ],
  } satisfies Record<AppType, readonly string[]>,
  hints: {
    who: {
      solo: [
        'personal', 'solo', 'myself', 'my own', 'single user', 'individual', 'my dog', 'my cat',
        'my family', 'for me', 'freelancer', 'hobby', 'private', 'daily',
      ],
      users: [
        'customers', 'shoppers', 'bakery', 'public', 'visitors', 'users', 'patients', 'students',
        'neighbors', 'residents', 'guests', 'readers', 'members', 'clients', 'learners', 'players',
      ],
      team: [
        'team', 'teams', 'staff', 'workspace', 'org', 'organization', 'internal', 'admins',
        'employees', 'operators', 'crew', 'doctors', 'clinicians', 'reception', 'nurses',
      ],
    },
    hold: {
      none: ['stateless', 'static', 'brochure', 'no storage', 'calculator', 'converter', 'one-off'],
      local: [
        'browser', 'local', 'local-first', 'offline', 'offline-first', 'device', 'session',
        'flashcard', 'flashcards', 'notes', 'habit', 'streak', 'streaks', 'timer', 'presets',
      ],
      db: [
        'orders', 'accounts', 'database', 'postgres', 'sync', 'history', 'records', 'visits',
        'vaccinations', 'prescriptions', 'booking', 'bookings', 'inventory', 'lending', 'borrow',
        'invoices', 'tickets', 'schedule', 'scheduling', 'clinic', 'multi-tenant', 'billing',
        'patients', 'entries', 'logs',
      ],
    },
    reach: {
      web: ['browser', 'url', 'desktop', 'workstation', 'wide screen', 'widescreen', 'keyboard', 'spreadsheet', 'laptop'],
      mobile: ['phone', 'mobile', 'pocket', 'touch', 'ios', 'android', 'iphone', 'swipe', 'gestures', 'on the go'],
      both: ['everywhere', 'desktop and mobile', 'responsive', 'cross-device', 'cross-platform', 'all devices', 'pwa'],
    },
  },
} as const;

export const QUESTION_TABLE: Record<AppType, readonly QuestionDef[]> = {
  website: [
    {
      id: 'who',
      prompt: 'Who is visiting this website?',
      hint: 'Shapes tone, reading depth, and primary call to action.',
      linkedItemId: 'app-hero',
      options: [
        { value: 'users', label: 'Public visitors', hint: 'Clear entry and trust signals' },
        { value: 'solo', label: 'Niche readers', hint: 'Focused editorial flow' },
        { value: 'team', label: 'Partners & buyers', hint: 'Spec-led proof and contact' },
      ],
    },
    {
      id: 'hold',
      prompt: 'What needs to be stored or captured?',
      hint: 'Determines whether a backend form or static bundle suffices.',
      linkedItemId: 'app-content',
      options: [
        { value: 'none', label: 'Pure static content', hint: 'No runtime database' },
        { value: 'local', label: 'Browser preferences', hint: 'Saved theme or reading state' },
        { value: 'db', label: 'Lead or CMS records', hint: 'Server endpoint or headless CMS' },
      ],
    },
    {
      id: 'reach',
      prompt: 'Where should people open it first?',
      hint: 'Sets viewport priority and navigation density.',
      linkedItemId: 'app-cta',
      options: [
        { value: 'both', label: 'Desktop & mobile equally', hint: 'Fluid responsive layout' },
        { value: 'web', label: 'Desktop wide screen', hint: 'Multi-column editorial grid' },
        { value: 'mobile', label: 'Phone first', hint: 'Thumb-reach navigation' },
      ],
    },
  ],
  webApp: [
    {
      id: 'who',
      prompt: 'Who uses this web app day to day?',
      hint: 'Clarifies onboarding, roles, and workflow speed.',
      linkedItemId: 'app-nav',
      options: [
        { value: 'users', label: 'Customers / end users', hint: 'Zero-friction task flow' },
        { value: 'solo', label: 'Individual creator', hint: 'Fast local workspace' },
        { value: 'team', label: 'Small internal team', hint: 'Shared state & audit trail' },
      ],
    },
    {
      id: 'hold',
      prompt: 'What should the app hold onto between sessions?',
      hint: 'Drives persistence, offline recovery, and schema.',
      linkedItemId: 'app-store',
      options: [
        { value: 'local', label: 'Local browser storage', hint: 'Instant load, zero login' },
        { value: 'db', label: 'Database & server records', hint: 'Orders, items, or history' },
        { value: 'none', label: 'One-shot session only', hint: 'Export before closing' },
      ],
    },
    {
      id: 'reach',
      prompt: 'Which screens matter most in v1?',
      hint: 'Locks desktop vs. narrow-screen interaction scope.',
      linkedItemId: 'app-main',
      options: [
        { value: 'both', label: 'Desktop build, mobile review', hint: 'Full canvas desktop, sheet mobile' },
        { value: 'web', label: 'Desktop workstation', hint: 'Keyboard & split-pane focus' },
        { value: 'mobile', label: 'Phone-first workflow', hint: 'Single-column touch actions' },
      ],
    },
  ],
  saas: [
    {
      id: 'who',
      prompt: 'Who owns and operates the workspace?',
      hint: 'Defines tenant isolation and role boundaries.',
      linkedItemId: 'app-nav',
      options: [
        { value: 'team', label: 'Organizations & teams', hint: 'Invites, roles, shared records' },
        { value: 'users', label: 'Self-serve solo accounts', hint: 'Individual billing & projects' },
        { value: 'solo', label: 'Internal ops admins', hint: 'Single-tenant control room' },
      ],
    },
    {
      id: 'hold',
      prompt: 'What core records live in the system?',
      hint: 'Sets relational entities, permissions, and exports.',
      linkedItemId: 'app-store',
      options: [
        { value: 'db', label: 'Multi-tenant database', hint: 'Users, orgs, and audit log' },
        { value: 'local', label: 'Client cache + cloud sync', hint: 'Optimistic local edits' },
        { value: 'none', label: 'Stateless pass-through', hint: 'No stored customer PII' },
      ],
    },
    {
      id: 'reach',
      prompt: 'How do teams access the product?',
      hint: 'Determines responsive breakpoints and export surfaces.',
      linkedItemId: 'app-main',
      options: [
        { value: 'web', label: 'Desktop browser', hint: 'Dense tables & inspector panels' },
        { value: 'both', label: 'Desktop + mobile approvals', hint: 'Full web + quick mobile actions' },
        { value: 'mobile', label: 'Field mobile companion', hint: 'Checklists & notifications' },
      ],
    },
  ],
  game: [
    {
      id: 'who',
      prompt: 'Who is playing in a session?',
      hint: 'Determines single-player loop vs. turn/room sync.',
      linkedItemId: 'app-hud',
      options: [
        { value: 'solo', label: 'Single player', hint: 'Immediate start, local bests' },
        { value: 'users', label: 'Pass-and-play / local', hint: 'Shared screen turns' },
        { value: 'team', label: 'Online multiplayer', hint: 'Server-authoritative rooms' },
      ],
    },
    {
      id: 'hold',
      prompt: 'What progress persists after a run?',
      hint: 'Decides localStorage saves vs. shared leaderboards.',
      linkedItemId: 'app-stage',
      options: [
        { value: 'local', label: 'High scores & unlocks locally', hint: 'Zero account required' },
        { value: 'none', label: 'Pure arcade run', hint: 'Fresh board every load' },
        { value: 'db', label: 'Cloud profile & leaderboard', hint: 'Shared scores & auth' },
      ],
    },
    {
      id: 'reach',
      prompt: 'How do players control the game?',
      hint: 'Fixes keyboard/mouse bindings vs. touch controls.',
      linkedItemId: 'app-controls',
      options: [
        { value: 'both', label: 'Keyboard + touch controls', hint: 'WASD/arrows plus on-screen tap' },
        { value: 'web', label: 'Keyboard & mouse', hint: 'Precision desktop play' },
        { value: 'mobile', label: 'Touch gestures only', hint: 'Portrait one-thumb play' },
      ],
    },
  ],
  threejs: [
    {
      id: 'who',
      prompt: 'Who explores the 3D scene?',
      hint: 'Shapes camera constraints and guided presets.',
      linkedItemId: 'app-viewport',
      options: [
        { value: 'users', label: 'Interactive visitors', hint: 'Orbit, inspect, guided shots' },
        { value: 'solo', label: 'Designer / creator', hint: 'Free camera & lighting tweaks' },
        { value: 'team', label: 'Reviewers & stakeholders', hint: 'Annotations & view links' },
      ],
    },
    {
      id: 'hold',
      prompt: 'What scene state needs saving?',
      hint: 'Separates static asset loading from persisted presets.',
      linkedItemId: 'app-hud',
      options: [
        { value: 'local', label: 'Camera & material presets', hint: 'URL or localStorage state' },
        { value: 'none', label: 'Deterministic procedural scene', hint: 'Rebuilt on load' },
        { value: 'db', label: 'Uploaded models & scenes', hint: 'Asset storage & sharing' },
      ],
    },
    {
      id: 'reach',
      prompt: 'Which GPU/viewport budget applies?',
      hint: 'Controls post-processing, DPR cap, and touch orbit.',
      linkedItemId: 'app-controls',
      options: [
        { value: 'web', label: 'Desktop WebGL', hint: 'Rich lighting & orbit controls' },
        { value: 'both', label: 'Desktop + mobile fallback', hint: 'Adaptive DPR & touch pinch' },
        { value: 'mobile', label: 'Mobile WebGL', hint: 'Lightweight meshes & low draw calls' },
      ],
    },
  ],
  mobile: [
    {
      id: 'who',
      prompt: 'Who is holding the phone?',
      hint: 'Sets thumb-zone ergonomics and onboarding speed.',
      linkedItemId: 'app-screen',
      options: [
        { value: 'users', label: 'Everyday consumers', hint: 'Simple 3-tab bottom bar' },
        { value: 'solo', label: 'Personal tracker user', hint: 'Fast daily logging' },
        { value: 'team', label: 'On-the-go operators', hint: 'Quick triage & approvals' },
      ],
    },
    {
      id: 'hold',
      prompt: 'How should offline data behave?',
      hint: 'Guides local cache vs. sync conflicts.',
      linkedItemId: 'app-sheet',
      options: [
        { value: 'local', label: 'Offline-first on device', hint: 'Instant writes, zero spinner' },
        { value: 'db', label: 'Cloud sync across devices', hint: 'Account & background sync' },
        { value: 'none', label: 'Live stateless lookups', hint: 'Minimal storage footprint' },
      ],
    },
    {
      id: 'reach',
      prompt: 'Which mobile form factor leads?',
      hint: 'Determines gestures, safe areas, and desktop preview.',
      linkedItemId: 'app-nav',
      options: [
        { value: 'mobile', label: 'Phone portrait (390px)', hint: 'Bottom sheet & >=44px targets' },
        { value: 'both', label: 'Mobile PWA + desktop companion', hint: 'Installable everywhere' },
        { value: 'web', label: 'Responsive web shell', hint: 'Shared codebase first' },
      ],
    },
  ],
};

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'for', 'with', 'to', 'of', 'in', 'on', 'at', 'by',
  'from', 'that', 'this', 'these', 'those', 'is', 'are', 'be', 'being', 'build', 'create',
  'make', 'app', 'need', 'want', 'where', 'when', 'how', 'who', 'what', 'can', 'will', 'would',
  'should', 'my', 'our', 'your', 'their', 'it', 'its', 'something', 'people', 'use', 'using',
  'simple', 'minimal', 'interactive', 'tiny', 'little', 'just', 'built', 'made', 'help',
  'new', 'good', 'great', 'custom', 'modern', 'clean', 'easy', 'fast', 'quick',
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesKeyword(lowerText: string, keyword: string): boolean {
  const kw = keyword.toLowerCase();
  const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegex(kw)}($|[^a-z0-9])`, 'i');
  return pattern.test(lowerText);
}

export interface PromptSignals {
  rankedTypes: AppType[];
  topScore: number;
  matchedTerms: string[];
  topics: string[];
  hints: Partial<Record<QuestionId, string>>;
  isAmbiguous: boolean;
}

export function extractTopicsFromPrompt(promptText: string, maxTopics = 4): string[] {
  const tokens = promptText
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ''))
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));

  const unique: string[] = [];
  for (const tok of tokens) {
    if (!unique.includes(tok)) {
      unique.push(tok);
      if (unique.length >= maxTopics) break;
    }
  }
  return unique;
}

const INTERACTIVE_FALLBACK_VERBS = [
  'track', 'manage', 'calculate', 'log', 'logbook', 'monitor', 'record', 'compare',
  'plan', 'generate', 'convert', 'measure', 'organize', 'catalog', 'sort', 'search', 'filter',
];

export function extractPromptSignals(promptText: string): PromptSignals {
  const lower = promptText.toLowerCase();
  const matchedTerms: string[] = [];

  const scores = APP_TYPE_CARDS.map((card, index) => {
    const keywords = ALIAS_TABLE.types[card.id];
    let score = 0;
    for (const kw of keywords) {
      if (matchesKeyword(lower, kw)) {
        score += kw.includes(' ') ? 3 : 2;
        if (!matchedTerms.includes(kw)) matchedTerms.push(kw);
      }
    }
    return { id: card.id, score, index };
  });

  // Fallback heuristics for arbitrary prompts with action verbs / interactive data cues
  if (scores.every((s) => s.score === 0) && promptText.trim().length > 0) {
    if (INTERACTIVE_FALLBACK_VERBS.some((verb) => matchesKeyword(lower, verb))) {
      const idx = scores.findIndex((s) => s.id === 'webApp');
      if (idx >= 0) scores[idx].score += 1;
    }
  }

  scores.sort((a, b) => b.score - a.score || a.index - b.index);
  const topScore = scores[0]?.score ?? 0;

  const hints: Partial<Record<QuestionId, string>> = {};
  for (const qId of ['who', 'hold', 'reach'] as const) {
    const h = extractHintForQuestion(promptText, qId);
    if (h) hints[qId] = h;
  }

  const topics = extractTopicsFromPrompt(promptText, 4);

  return {
    rankedTypes: scores.map((s) => s.id),
    topScore,
    matchedTerms: matchedTerms.slice(0, 4),
    topics,
    hints,
    isAmbiguous: promptText.trim().length > 0 && topScore === 0,
  };
}

export function rankAppTypes(promptText: string): AppType[] {
  return extractPromptSignals(promptText).rankedTypes;
}

export function extractHintForQuestion(promptText: string, questionId: QuestionId): string | null {
  const lower = promptText.toLowerCase();
  const map = ALIAS_TABLE.hints[questionId];
  for (const [choice, keywords] of Object.entries(map)) {
    for (const kw of keywords) {
      if (matchesKeyword(lower, kw)) return choice;
    }
  }
  return null;
}

export function startPhase(
  ctx: Pick<VisualizerContext, 'pickedType' | 'answers' | 'decisions' | 'promptText' | 'attachments'>,
): StartPhase {
  if (!ctx.pickedType) {
    const hasDraft = ctx.promptText.trim().length > 0 || ctx.attachments.length > 0;
    return hasDraft ? 'drafting' : 'empty';
  }
  const answerCount = Object.keys(ctx.answers).length;
  const settledCount = Object.values(ctx.decisions).filter((d) => d.confirmed).length;
  if (answerCount > 0 || settledCount > 0) {
    return 'refining';
  }
  return 'picked';
}

export function deriveGapCards(
  pickedType: AppType | null,
  answers: Partial<Record<QuestionId, string>>,
  decisions: Record<string, DecisionRecord>,
  sheets: Sheet[],
): GapCard[] {
  if (!pickedType) return [];
  const gaps: GapCard[] = [];

  const questions = QUESTION_TABLE[pickedType];
  for (const q of questions) {
    const answered = answers[q.id];
    const existing = decisions[`q:${q.id}`];
    gaps.push({
      id: `q:${q.id}`,
      title:
        q.id === 'who'
          ? 'Target audience'
          : q.id === 'hold'
            ? 'Data & persistence'
            : 'Reach & viewport',
      description: q.prompt,
      questionId: q.id,
      status: existing
        ? existing.confirmed
          ? 'settled'
          : 'open'
        : answered
          ? 'settled'
          : 'open',
      suggestedChoice: existing?.choice ?? answered,
      suggestedNote: existing?.note,
    });
  }

  // Gap rules derived from pickedType, answers, and System sheet content
  const systemSheet = sheets.find((s) => s.kind === 'system');
  const systemText = (systemSheet?.items ?? []).map((i) => i.label.toLowerCase()).join(' ');
  const holdChoice = answers.hold;

  if (pickedType === 'saas' || holdChoice === 'db' || systemText.includes('database') || systemText.includes('orders')) {
    const authDecision = decisions['gap:auth'];
    gaps.push({
      id: 'gap:auth',
      title: 'Authentication & access',
      description: 'Database or user records detected — decide how people sign in or stay guest.',
      status: authDecision?.confirmed ? 'settled' : 'open',
      suggestedChoice: authDecision?.choice,
      suggestedNote: authDecision?.note,
    });
  }

  if (pickedType === 'saas' || pickedType === 'webApp' || systemText.includes('deploy') || systemText.includes('vercel')) {
    const deployDecision = decisions['gap:deploy'];
    gaps.push({
      id: 'gap:deploy',
      title: 'Deployment target',
      description: 'Confirm hosting runtime (static client bundle vs. local Node + cloud deploy).',
      status: deployDecision?.confirmed ? 'settled' : 'open',
      suggestedChoice: deployDecision?.choice,
      suggestedNote: deployDecision?.note,
    });
  }

  return gaps;
}
