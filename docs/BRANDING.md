# Brand and copy

Edit the display name, tagline, domain, Instagram handle, coach details and certification order in `src/content/brand.ts`. The header, footer, metadata, About page and email templates read this file. Use “the trainer” in product copy. The About page carries the trainer’s name and certifications. The production origin is `https://garagetraining.net`.

## Catalog

Edit `src/products.config.ts` for product names, display order, descriptions, audiences, monthly USD prices, availability and fulfillment. Each product uses the same six sections, in order.

1. What it is
2. Who it's for
3. Requirements
4. What's included
5. How it works
6. Price

Keep the athlete app key `training` when renaming it. Coaching subscriptions open intake. App subscriptions grant access. The Stripe setup script prints the monthly price environment variables. Historical prices stay mapped to existing subscriptions.

## Copy rules

- Use short, plain sentences. Describe the service, duration, sessions, equipment, testing, check-ins, athlete requirements or measurements. Use confirmed requirements only.
- Describe baseball first, including throwing, strength and hitting. State that athletes from any sport and the general population can participate.
- Name each section by its contents. Label each action with a verb and its object. Describe account, billing and email states factually.
- Omit slogans, motivation, emotional appeals, superlatives, exclamation marks and promises of results. Exclude “elite”, “best”, “unleash”, “dominate”, “transform”, “next level” and “freak”. Apply these rules to page text, forms, emails, empty states and new content.
- Use the garage, strength equipment and baseball as visual subjects. Exclude running and track imagery and language.

## Theme and photographs

`src/theme/tokens.css` defines the two palettes, self-hosted Barlow Condensed Bold and DM Sans fonts, square edges, thin rules and CSS grain. The dark artwork samples are near-black `#161712` and umber `#2c2419`. Brass `#bc9d71` and tan `#dec49f` come from the artwork. Bone and rust complete the palette. Check normal text at 4.5:1 and focus and control boundaries at 3:1 in both themes.

Owner-authorized WebP files are in `public/brand/photos/`. The downloaded JPEGs are in its `originals/` subdirectory. The garage interior (IMG_2777), rack (IMG_2760), floor barbell (IMG_2740) and bench (IMG_2761) came from the [home page](https://www.garagetraining.net/) and [services store](https://www.garagetraining.net/services-store). The German shepherd artwork came from the [About page](https://www.garagetraining.net/about).

Product cards and detail pages use the 800 × 900 WebP crops in `public/brand/photos/products/` and the alt text in the catalog. The original IMG_2761 photo shows the belt squat platform and yellow strap. The Coach Database chart keeps its original proportions.

## Coaching intake delivery

Set `COACH_INTAKE_EMAIL` to the coach's mailbox and include their sign-in address in `ADMIN_EMAILS`. The existing Resend credentials deliver a link to the admin dashboard. Intake answers are visible to admins. The local demo records a simulated delivery. The outbox retries failures and uses the same delivery ID on each attempt.
