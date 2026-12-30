export const DRAWER_HANDOFF_KEY = 'nayacura_ai_drawer_handoff';

export const LANGUAGE_OPTIONS = [
  { id: 'en', label: 'EN' },
  { id: 'ta', label: 'தமிழ்' },
  { id: 'tanglish', label: 'Tanglish' },
];

const ACRONYMS = new Set(['sti', 'zsr', 'ed', 'pe', 'pcos']);

export function formatSlugLabel(slug) {
  return String(slug || '')
    .trim()
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase();
      if (ACRONYMS.has(lower)) return lower.toUpperCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

const ROUTE_CONTEXTS = [
  {
    match: (path) => path.startsWith('/consult-sexologist') || path.startsWith('/video-consult'),
    badge: 'Specialist Guide',
    prompts: {
      en: [
        'Should I book a sexologist, urologist, or therapist?',
        'Are video consultations camera-optional?',
        'What happens in a first private consultation?',
      ],
      ta: [
        'பாலியல் மருத்துவர் அல்லது ஆலோசகரில் யாரைத் தேர்ந்தெடுக்க வேண்டும்?',
        'வீடியோ ஆலோசனையில் கேமரா ஆஃப் செய்யலாமா?',
        'முதல் ஆலோசனையில் என்ன நடக்கும்?',
      ],
      tanglish: [
        'Sexologist, urologist, illa therapist-la yaara book panradhu?',
        'Video call-la camera off vachu audio-la pesalama?',
        'First consultation-la enna nadakkum?',
      ],
    },
  },
  {
    match: (path) => path.startsWith('/lab-tests'),
    badge: 'Lab Testing Help',
    prompts: {
      en: [
        'How does discreet at-home sample collection work?',
        'Which hormone or STI test should I choose?',
        'Are my lab reports completely confidential?',
      ],
      ta: [
        'வீட்டிலேயே ரகசிய பரிசோதனை எப்படி நடக்கும்?',
        'எந்த ஹார்மோன் அல்லது STI பரிசோதனை சரியானது?',
        'பரிசோதனை முடிவுகள் ரகசியமாக இருக்குமா?',
      ],
      tanglish: [
        'At-home discreet sample collection eppadi work aagum?',
        'Hormone panel illa STI test-la edhu choose panradhu?',
        'Lab reports 100% private-a irukkuma?',
      ],
    },
  },
  {
    match: (path) => path.startsWith('/wellness-store'),
    badge: 'Wellness Store Help',
    prompts: {
      en: [
        'How discreet is plain-box delivery?',
        'Should I consult a doctor before taking any supplement?',
        'Who can help me choose the right wellness option?',
      ],
      ta: [
        'பொருட்கள் எவ்வளவு ரகசியமான பேக்கிங்கில் வரும்?',
        'மருத்துவரைக் கேட்ட பிறகே மாத்திரை எடுக்க வேண்டுமா?',
        'சரியான ஆலோசனைக்கு யாரைத் தொடர்பு கொள்ளலாம்?',
      ],
      tanglish: [
        'Plain-box delivery evlo discreet-a irukkum?',
        'Tablet or supplement edukka munnadi doctor ketkanuma?',
        'Correct specialist-a eppadi choose panradhu?',
      ],
    },
  },
  {
    match: (path) => path.startsWith('/psychiatry'),
    badge: 'Psychiatry Guide',
    prompts: {
      en: [
        'What is the difference between a psychiatrist and a psychologist?',
        'Can anxiety or depression medicines affect libido?',
        'How private is an online psychiatry consultation?',
      ],
      ta: [
        'மனநல மருத்துவர் மற்றும் ஆலோசகருக்கு என்ன வித்தியாசம்?',
        'மன அழுத்த மாத்திரைகள் பாலியல் ஆசையை பாதிக்குமா?',
        'ஆன்லைன் மனநல ஆலோசனை எவ்வளவு ரகசியமானது?',
      ],
      tanglish: [
        'Psychiatrist-kum psychologist-kum enna difference?',
        'Anxiety/depression tablets libido-ai affect pannuma?',
        'Online psychiatry consultation evlo private-a irukkum?',
      ],
    },
  },
  {
    match: (path) => path.startsWith('/rehabilitation'),
    badge: 'Recovery Guide',
    prompts: {
      en: [
        'Which rehabilitation program fits my concern?',
        'How do weekly check-ins work in the 4-week plan?',
        'Are habit recovery sessions completely confidential?',
      ],
      ta: [
        'என் பிரச்சனைக்கு எந்த மறுவாழ்வு திட்டம் சரியானது?',
        '4 வார திட்டத்தில் வாராந்திர ஆலோசனை எப்படி நடக்கும்?',
        'மறுவாழ்வு அமர்வுகள் ரகசியமாக இருக்குமா?',
      ],
      tanglish: [
        'En problem-ku entha rehabilitation program best?',
        '4-week plan-la weekly check-ins eppadi nadakkum?',
        'Habit recovery sessions 100% private-a irukkuma?',
      ],
    },
  },
  {
    match: (path) => path.startsWith('/intimate-procedures'),
    badge: 'Procedure Guidance',
    prompts: {
      en: [
        'What happens before a daycare intimate procedure?',
        'Which specialist evaluates whether a procedure is needed?',
        'How confidential are clinic visits?',
      ],
      ta: [
        'சிகிச்சைக்கு முன் மருத்துவ மதிப்பீடு எப்படி இருக்கும்?',
        'எந்த நிபுணர் சிகிச்சை தேவையா எனக் கூறுவார்?',
        'மருத்துவமனை வருகை ரகசியமாக இருக்குமா?',
      ],
      tanglish: [
        'Procedure thevaiya nu entha doctor check pannuvaanga?',
        'Daycare procedure-ku munnadi enna evaluation irukkum?',
        'Clinic visit 100% private-a irukkuma?',
      ],
    },
  },
];

const DEFAULT_PROMPTS = {
  en: [
    'Should I see a doctor or a counsellor first?',
    'How do I manage intimacy performance anxiety?',
    'How private is a Nayacura consultation?',
  ],
  ta: [
    'மருத்துவர் அல்லது ஆலோசகரில் யாரை முதலில் சந்திக்க வேண்டும்?',
    'உடலுறவு குறித்த பதற்றத்தை எப்படி குறைப்பது?',
    'நயாகுரா ஆலோசனை எவ்வளவு ரகசியமானது?',
  ],
  tanglish: [
    'Doctor illa counsellor-la yaara first paakkanum?',
    'Intimacy anxiety-a eppadi calm panradhu?',
    'Nayacura consultation evlo confidential?',
  ],
};

/**
 * Returns a page-aware badge and quick-question chips for the mini AI drawer.
 */
export function getDrawerContext(pathname = '/', language = 'en') {
  const safeLang = language === 'ta' || language === 'tanglish' ? language : 'en';
  const path = String(pathname || '/').toLowerCase();

  if (path.startsWith('/condition/')) {
    const slug = path.slice('/condition/'.length).split('/')[0];
    const condition = formatSlugLabel(slug);
    if (condition) {
      const promptsByLang = {
        en: [
          `What causes ${condition} and when should I see a specialist?`,
          `Should I consult a doctor or counsellor for ${condition}?`,
          'Are online consultations camera-optional?',
        ],
        ta: [
          `${condition} பிரச்சனைக்கு எந்த மருத்துவரை அணுக வேண்டும்?`,
          'ஆரம்ப அறிகுறிகள் இருந்தால் என்ன செய்யலாம்?',
          'கேமரா ஆஃப் செய்து ஆடியோ ஆலோசனை பெறலாமா?',
        ],
        tanglish: [
          `${condition}-ku entha specialist-a consult panradhu?`,
          `${condition} pathi doctor kitta ketka munnadi enna note pannanum?`,
          'Video call-la camera off vachu pesalama?',
        ],
      };
      return {
        badge: condition,
        prompts: promptsByLang[safeLang],
      };
    }
  }

  const matched = ROUTE_CONTEXTS.find((item) => item.match(path));
  if (matched) {
    return {
      badge: matched.badge,
      prompts: matched.prompts[safeLang],
    };
  }

  return {
    badge: 'Confidential Care',
    prompts: DEFAULT_PROMPTS[safeLang],
  };
}

export function resolveDrawerLink(rawTarget) {
  const target = String(rawTarget || '').trim();
  if (!target) return null;
  if (target === '/doctors' || target.startsWith('/doctors?')) {
    return { type: 'internal', href: target.replace(/^\/doctors/, '/consult-sexologist') };
  }
  if (/^\/(?!\/)/.test(target)) {
    return { type: 'internal', href: target };
  }
  if (/^https:\/\//i.test(target)) {
    return { type: 'external', href: target };
  }
  return null;
}

export function buildPortalAiUrl({ voice = false, language = 'en', conversationId = null } = {}) {
  const params = new URLSearchParams();
  if (voice) params.set('voice', '1');
  if (language === 'ta' || language === 'tanglish' || language === 'en') {
    params.set('lang', language);
  }
  if (conversationId) {
    params.set('conversationId', conversationId);
  }
  const query = params.toString();
  return query ? `/ai?${query}` : '/ai';
}

export function saveDrawerHandoff({ messages = [], conversationId = null, language = 'en' }) {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  const cleanMessages = (Array.isArray(messages) ? messages : [])
    .filter((item) => item && (item.role === 'user' || item.role === 'assistant') && String(item.content || '').trim())
    .slice(-30);
  if (!cleanMessages.length && !conversationId) {
    window.sessionStorage.removeItem(DRAWER_HANDOFF_KEY);
    return;
  }
  try {
    window.sessionStorage.setItem(
      DRAWER_HANDOFF_KEY,
      JSON.stringify({
        conversationId: conversationId || null,
        language: language === 'ta' || language === 'tanglish' ? language : 'en',
        messages: cleanMessages,
      }),
    );
  } catch {
    /* sessionStorage may be blocked */
  }
}

export function consumeDrawerHandoff() {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(DRAWER_HANDOFF_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(DRAWER_HANDOFF_KEY);
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const language =
      parsed.language === 'ta' || parsed.language === 'tanglish' ? parsed.language : 'en';
    const messages = (Array.isArray(parsed.messages) ? parsed.messages : [])
      .filter((item) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string')
      .map((item, idx) => ({
        id: typeof item.id === 'string' && item.id ? item.id : `handoff-${idx}`,
        role: item.role,
        content: item.content,
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
        ...(Array.isArray(item.sources)
          ? {
              sources: item.sources.filter(
                (src) => src && typeof src.title === 'string' && typeof src.url === 'string' && src.url.startsWith('https://'),
              ),
            }
          : {}),
      }));
    return {
      conversationId: typeof parsed.conversationId === 'string' ? parsed.conversationId : null,
      language,
      messages,
    };
  } catch {
    return null;
  }
}
