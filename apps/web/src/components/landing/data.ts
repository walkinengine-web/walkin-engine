/**
 * WalkIn Engine — landing page content.
 * Copy follows docs/DESIGN_SPEC.md from the design asset pack. Sample numbers
 * in the dashboard/report visuals are illustrative previews (product-truth
 * rule): no real customer metrics are implied until connected data proves it.
 */

export const NAV_LINKS = [
  { label: 'Product', href: '#product' },
  { label: 'Solutions', href: '/solutions' },
  { label: 'Rank Check', href: '/rank-check' },
  { label: 'Resources', href: '/resources' },
  { label: 'Pricing', href: '/pricing' },
];

export const HERO_TRUST = [
  { icon: 'shield', text: 'No Credit Card for Checkup' },
  { icon: 'bolt', text: 'Quick & Easy Setup' },
  { icon: 'layers', text: 'Built for All Businesses' },
  { icon: 'globe', text: 'Global & Multi-Industry' },
] as const;

export const CHALLENGE_CARDS = [
  { icon: 'search', title: 'Hard to Get Noticed?', body: 'People may not find your business when searching locally.' },
  { icon: 'trophy', title: 'Competitors Getting Ahead?', body: "You don't always know what competitors are doing locally." },
  { icon: 'star', title: 'Reviews Piling Up?', body: 'Feedback needs attention, analysis and timely responses.' },
  { icon: 'megaphone', title: 'Marketing Without a Plan?', body: 'Content and promotions become inconsistent and time-consuming.' },
  { icon: 'settings', title: 'Too Many Tools?', body: 'Important business information is scattered across platforms.' },
  { icon: 'chart', title: 'Not Knowing What Works?', body: 'Activity and impressions don\'t always translate into customers.' },
] as const;

export const BENEFIT_CARDS = [
  { icon: 'layers', title: 'All-in-One Workspace', body: 'Manage every growth lever from one place, not a pile of tabs.' },
  { icon: 'bot', title: 'Specialized AI Agents', body: 'A team of agents, each expert in one part of local growth.' },
  { icon: 'target', title: 'Actionable Recommendations', body: 'Clear next steps ranked by impact, not vague advice.' },
  { icon: 'megaphone', title: 'From Insights to Action', body: 'Turn what the data shows into campaigns and content that run.' },
  { icon: 'shield', title: 'Full Transparency', body: 'Every recommendation shows its evidence and its source.' },
  { icon: 'storefront', title: 'Built for Every Business', body: 'Strategies adapt to your industry, city and goals.' },
] as const;

export const DEPARTMENTS = [
  { code: 'INTELLIGENCE', label: 'Business Intelligence' },
  { code: 'SEO', label: 'SEO & Ranking' },
  { code: 'REPUTATION', label: 'Reputation & Customer Experience' },
  { code: 'MARKETING', label: 'Content & Marketing' },
  { code: 'OPERATIONS', label: 'Business Operations' },
  { code: 'GROWTH', label: 'Performance & Growth' },
] as const;

export const WORKFLOW_STEPS = [
  {
    n: '1',
    icon: 'globe',
    title: 'Connect',
    body: 'Add your business (GBP, website, and more).',
  },
  {
    n: '2',
    icon: 'search',
    title: 'Understand',
    body: 'AI analyzes your business and market.',
  },
  {
    n: '3',
    icon: 'chart',
    title: 'Discover',
    body: 'Get opportunities, issues and priorities.',
  },
  {
    n: '4',
    icon: 'megaphone',
    title: 'Take Action',
    body: 'Approve and track real improvements.',
  },
] as const;

export const WORKFORCE_FEATURES = [
  { icon: 'search', label: 'Research & Insights' },
  { icon: 'layers', label: 'Local Visibility' },
  { icon: 'star', label: 'Reviews & CX' },
  { icon: 'megaphone', label: 'Content & Marketing' },
  { icon: 'settings', label: 'Operations & Automation' },
  { icon: 'chart', label: 'Performance & Growth' },
] as const;

export const INDUSTRIES = [
  { label: 'Salons & Spas' },
  { label: 'Restaurants & Cafes' },
  { label: 'Clinics & Healthcare' },
  { label: 'Retail Stores' },
  { label: 'Pet Care & Grooming' },
  { label: 'Fitness & Gyms' },
  { label: 'Home Services' },
  { label: 'Professional Services' },
] as const;

export const COMPETITOR_POINTS = [
  'Discover local competitors',
  'Compare business profiles',
  'Find keyword opportunities',
  'Understand review themes',
  'Create visuals and reports',
  'Get clear growth opportunities',
] as const;

export const REPUTATION_POINTS = [
  'Monitor and analyze reviews',
  'Generate replies with AI',
  'Plan content and promotions',
  'Create engaging posts and creative',
  'Publish through supported platforms',
] as const;

export const REPORT_POINTS = [
  "Track your business performance",
  'See what is worked on and results',
  'View verified actions and insights',
  'Understand trends and opportunities',
  'Get clear, friendly next steps',
] as const;

export const PRICING = [
  {
    name: 'Starter',
    tag: 'Get started with the essentials.',
    price: null as number | null,
    badge: null,
    features: ['Business profile audit', 'Essential review tools', 'Basic AI insights', 'Core business dashboard'],
  },
  {
    name: 'Growth',
    tag: 'Do more with advanced growth.',
    price: null as number | null,
    badge: 'Most Popular',
    features: ['Everything in Starter', 'Advanced competitor insights', 'Expanded content capabilities', 'More automation workflows', 'Advanced reporting'],
  },
  {
    name: 'Pro',
    tag: 'For growing and multi-location businesses.',
    price: null as number | null,
    badge: null,
    features: ['Everything in Growth', 'Advanced AI workflows', 'Expanded reporting', 'Multi-location management', 'Higher configurable limits'],
  },
] as const;

export const FOOTER_COLUMNS = [
  {
    title: 'Product',
    links: [
      { label: 'Features', href: '/#product' },
      { label: 'Live Workbench', href: '/#workbench' },
      { label: 'Pricing', href: '/pricing' },
      { label: 'Free Checkup', href: '/#checkup' },
    ],
  },
  {
    title: 'Solutions',
    links: [
      { label: 'All Industries', href: '/solutions' },
      { label: 'For Salons & Spas', href: '/solutions/salons-spas' },
      { label: 'For Restaurants', href: '/solutions/restaurants-cafes' },
      { label: 'For Clinics', href: '/solutions/clinics-healthcare' },
    ],
  },
  {
    title: 'Resources',
    links: [
      { label: 'Guides & Playbooks', href: '/resources' },
      { label: 'FAQ', href: '/faq' },
      { label: 'Security & Data', href: '/security' },
      { label: 'Pilot Program', href: '/pilot-agreement' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'About Us', href: '/about' },
      { label: 'Careers', href: '/careers' },
      { label: 'Contact', href: '/contact' },
      { label: 'Privacy Policy', href: '/privacy-policy' },
      { label: 'Terms of Service', href: '/terms' },
    ],
  },
] as const;

/** Illustrative dashboard figures — always shown with an "Illustrative preview" label. */
export const HERO_DASHBOARD = {
  health: 78,
  visibility: 79,
  avgRating: 4.6,
  reviewCount: 1282,
  competitorOpportunities: 3,
  growth: '+42%',
  illustrative: true,
} as const;

export const REVIEWS_SAMPLE = [
  { stars: 5, label: 'Positive', pct: 62 },
  { stars: 4, label: 'Neutral', pct: 23 },
  { stars: 3, label: 'Neutral', pct: 7 },
  { stars: 1, label: 'Critical', pct: 10 },
] as const;

export const REPORT_SAMPLE = {
  profileVisits: 8420,
  websiteClicks: 1286,
  calls: 227,
  visits: 52,
  visitsDelta: '+23%',
  clicksDelta: '-11%',
} as const;
