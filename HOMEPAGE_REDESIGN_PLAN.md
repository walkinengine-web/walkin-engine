# HOMEPAGE REDESIGN PLAN

## Screenshot Analysis

### Layout Structure
1. **Header**: Logo (WalkIn Engine) + Nav (Product, Solutions, Resources, Pricing) + Login + Start Free Trial
2. **Hero** (01-05): Badge "YOUR AI-POWERED BUSINESS GROWTH TEAM", headline, subheadline, description, 2 CTAs, trust badges, robot mascot + stats dashboard + phone mockup
3. **Challenge** (06): "Running a Business Is Hard Enough. Marketing Shouldn't Be." + 6 cards (Hard to Get Noticed, Competitors Getting Ahead, Reviews Piling Up, Marketing Without a Plan, Too Many Tools, Not Knowing What Works)
4. **Why WalkIn Engine** (07): "Your Business Growth. One Intelligent Workspace." + 6 cards (All-in-One Workspace, Specialized AI Agents, Actionable Recommendations, Built for Every Business, From Insights to Action, Full Transparency)
5. **AI Growth Team** (08): "Meet Your New AI Growth Team." + 6 agent icons + "Explore the AI Workforce →"
6. **How It Works** (09): 4 steps (Connect, Analyze, Discover, Take Action)
7. **Industries** (10): 8 industry cards with "View All Industries →"
8. **Competitor Comparison** (11): Side-by-side comparison table + "Know Your Competitors. Find Your Opportunities."
9. **Reviews & Marketing** (12): Customer Reviews 4.6★ + Reputation & Marketing
10. **Performance** (13): Business Performance bar chart + "Know What Happened. Know What To Do Next."
11. **Pricing**: 3 plans (Starter, Growth, Pro)
12. **Final CTA + Footer**

### Design System
- Primary: #c6f432 (lime green)
- Text: #11130e (near black)
- Background: white
- Soft bg: #f7f9f2
- Accent: #ff8b35 (orange)
- Cards: white with shadows
- Borders: light gray

### Components to Create
1. `header-redesign.tsx` - Nav with dropdowns
2. `hero-redesign.tsx` - Hero with mascot + stats + phone
3. `challenge-redesign.tsx` - 6 challenge cards
4. `why-redesign.tsx` - 6 value props
5. `ai-team-redesign.tsx` - 6 AI agents
6. `how-it-works-redesign.tsx` - 4 steps
7. `industries-redesign.tsx` - 8 industry cards
8. `competitor-redesign.tsx` - Comparison table
9. `reviews-redesign.tsx` - Reviews + marketing
10. `performance-redesign.tsx` - Bar chart + insights
11. `pricing-redesign.tsx` - 3 pricing cards
12. `final-cta-redesign.tsx` - CTA + footer
13. Update `page.tsx` - Use all new components

### Implementation Order
1. Header
2. Hero
3. Challenge
4. Why
5. AI Team
6. How It Works
7. Industries
8. Competitor
9. Reviews
10. Performance
11. Pricing
12. Final CTA
13. Update page.tsx
14. Test responsiveness
