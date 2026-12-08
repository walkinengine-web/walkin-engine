/**
 * Shared industry data for the /solutions hub and /solutions/[industry] pages.
 * Copy follows the product-truth rule: no invented customer metrics.
 * The `points` are what the AI team focuses on FIRST for that industry.
 */
export type Industry = {
  slug: string;
  label: string;
  blurb: string;
  points: string[];
};

export const INDUSTRIES: Industry[] = [
  {
    slug: 'salons-spas',
    label: 'Salons & Spas',
    blurb:
      'Keep your booking page and profile fresh, respond to reviews fast and stand out in "salon near me" searches.',
    points: [
      'Review replies that turn 4★ into regulars',
      'Weekly posts of your best work',
      'Local ranking watch vs. nearby salons',
    ],
  },
  {
    slug: 'restaurants-cafes',
    label: 'Restaurants & Cafes',
    blurb:
      'Show your menu and offers, win the "best restaurant near me" slot and answer every review before competitors do.',
    points: [
      'Menu & offer posting automation',
      'Review sentiment tracking',
      'Photo highlights of your dishes',
    ],
  },
  {
    slug: 'clinics-healthcare',
    label: 'Clinics & Healthcare',
    blurb:
      'Stay accurate and consistent across your profile, convert local searches into appointments and build calm, trustworthy reviews.',
    points: [
      'Service & hours accuracy checks',
      'Compliant, warm reply drafts',
      'Appointment-focused posts',
    ],
  },
  {
    slug: 'retail-stores',
    label: 'Retail Stores',
    blurb:
      'Turn your storefront into a local magnet: products, offers and reviews working for you around the clock.',
    points: [
      'Product & offer posts',
      'Local ranking vs. nearby stores',
      'Review velocity tracking',
    ],
  },
  {
    slug: 'pet-care-grooming',
    label: 'Pet Care & Grooming',
    blurb:
      'Make "pet grooming near me" land with you — happy-pet photos, fast replies and regular content that keeps you top of mind.',
    points: [
      'Happy-pet content ideas',
      'Quick, friendly review replies',
      'Local visibility tracking',
    ],
  },
  {
    slug: 'fitness-gyms',
    label: 'Fitness & Gyms',
    blurb:
      'Fill classes, answer prospects fast and outshine nearby gyms in the local pack with consistent, energetic content.',
    points: [
      'Class & offer promotion',
      'Prospect-question reply library',
      'Competitor rank watch',
    ],
  },
  {
    slug: 'home-services',
    label: 'Home Services',
    blurb:
      'Get found for "plumber / electrician / cleaner near me" — profile strength, reviews and local rank, managed for you.',
    points: [
      'Service-keyword optimization',
      'Review generation nudges',
      'Call & click tracking',
    ],
  },
  {
    slug: 'professional-services',
    label: 'Professional Services',
    blurb:
      'Law firms, consultants, agencies: convert high-intent local searches into leads with a profile that works while you sleep.',
    points: [
      'Authority-building posts',
      'Lead-intent keyword tracking',
      'Polished review responses',
    ],
  },
];

export const INDUSTRY_MAP: Record<string, Industry> = Object.fromEntries(
  INDUSTRIES.map((i) => [i.slug, i]),
);

/** The generic first-30-days sequence every industry follows in the product. */
export const FIRST_30_DAYS = [
  {
    n: '1',
    title: 'Connect & audit',
    body: 'Authorize your Google Business Profile. The AI team maps your profile, competitors and the local search landscape.',
  },
  {
    n: '2',
    title: 'Fix the basics',
    body: 'Categories, services, hours and photos — the accuracy issues that quietly cap your local visibility.',
  },
  {
    n: '3',
    title: 'Reviews come alive',
    body: 'The review engine starts drafting replies in your voice. You approve; it publishes.',
  },
  {
    n: '4',
    title: 'Content on autopilot',
    body: 'A content calendar fills your profile with posts that keep you in front of local searchers, week after week.',
  },
];
