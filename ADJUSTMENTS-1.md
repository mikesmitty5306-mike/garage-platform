Adjust the platform. Change config, the theme, content and brand assets wherever possible, not the core logic. The owner gives permission to reuse the images and text from https://www.garagetraining.net.

1. NAME
- Display name 'The Garage', tagline 'Garage Strength Systems', set in one place only (it may change).
- Domain garagetraining.net. Instagram @garagestrengthsystems. Coach: Michael Smith, Strength Training Coach.

2. PRODUCTS AND PRICES (configured through products.config only; all monthly; remove the yearly plans)
- Throwing, $200/month. A one-month throwing program with 1-on-1 coaching.
- Strength Training, $300/month. A one-month strength program with in-person 1-on-1 coaching for the physical demands of the athlete's sport.
- Remote Training 1-on-1, $200/month. Michael Smith builds the individualised program and coaches the athlete directly.
- Remote Training, $150/month. Michael Smith builds the individualised program. Keep the waitlist status and existing app entitlement.
- Remote Training: individualised program, no coach contact. Remote Training 1-on-1: individualised program plus direct coaching.
- Coach Database, $100/month. Coaches enter or import their own athletes’ assessment data, store it and run statistical analysis on it.
- Coaching services grant no app entitlement. After checkout, send the customer to a short intake form (name, sport, position, age, goals, injuries, availability). Store it and notify the coach in the admin dashboard and by email (mocked in dev).
- Update the Stripe setup script, the pricing page and the tests, including 'add products by config only'.

3. PHOTOS
- Download the owner's own images from garagetraining.net (the home page, /services-store and /about): the garage gym photos, the rack, the barbell on the rubber floor, and the 'THE GARAGE' German shepherd artwork.
- Save them in public/brand/photos/ with clear names and compressed web versions. Use them for the hero, the product pages and the About page.
- Remove and delete ALL stock photos from the repo. No track or running imagery or language anywhere.

4. LOOK (from the 'THE GARAGE' artwork)
- A near-black and dark-umber base, aged brass/tan accents (pick the exact tones from the artwork), parchment or bone text, and rust as a secondary accent.
- Tall heavy condensed headings like the artwork's lettering (a free Google font such as Oswald, Anton or Bebas Neue), with a clean sans for body text.
- Subtle grain or concrete texture made with CSS only. Square edges, thin rule lines, gritty but clean.
- Change it through src/theme/tokens.css and the shared components only. Keep WCAG AA contrast, in light and dark modes.

5. COPY (strict; rewrite ALL site text to meet it, including the hero, buttons, empty states and emails)
- Factual and requirement-driven. Every sentence states what the service is, what it involves, what is required of the athlete (sessions, frequency, equipment, testing, check-ins, duration), or what is measured.
- NO motivation, hype, slogans, inspirational lines, exclamation marks, superlatives ('elite', 'best', 'unleash', 'dominate', 'transform', 'next level', 'freak') or emotional appeals. No promises of results; describe the process and the requirements to produce a result.
- Short, plain sentences. Headings name things ('Throwing program', 'Requirements', 'What's included', 'Price'), not slogans. Buttons say what they do ('View programs', 'Subscribe', 'Start intake').
- Each product page uses the same structure: What it is / Who it's for / Requirements / What's included / How it works / Price.
- Baseball first (throwing, strength, hitting); any sport and the general population are welcome. State this plainly.
- About page: Michael Smith, Strength Training Coach, with these certifications in this order:
  - NSCA Certified Strength and Conditioning Specialist (CSCS)
  - Westside Barbell Strength and Conditioning
  - Driveline Baseball Foundations of Strength
  - Driveline Baseball Hitting
  - Driveline Baseball Pitch Design
  - American Red Cross CPR
- Use the German shepherd artwork on the About page. The home page credentials line lists CSCS.
- Add a test that fails if the banned words above, or '!', appear in content/ or the page text.

6. FINISH
- Update docs/BRANDING.md (include the copy rules), then run lint, typecheck and all tests.
- Summarise the changes, and anything you couldn't do, in MORNING_REPORT.md under 'Adjustments 1'.
