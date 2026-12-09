import { coachConnectorMode } from './lib/config'
import type { ProductStatus } from '@prisma/client'

export type ProductDefinition = {
  key: string
  name: string
  audience: string
  description: string
  who: string
  requirements: string
  includes: string
  process: string
  photoAlt: string
  photo: string
  status: ProductStatus
  monthly: number
  trialDays: number
} & (
  | { kind: 'coaching'; destination?: never; connector?: never }
  | { kind: 'app'; destination: string; connector?: string }
)

function visibility(key: string, fallback: ProductStatus): ProductStatus {
  const value = process.env[key] || fallback
  if (!['live', 'waitlist', 'hidden'].includes(value))
    throw new Error('Invalid product status in ' + key)
  return value as ProductStatus
}
export const products: ProductDefinition[] = [
  {
    key: 'throwing',
    name: 'Throwing',
    audience: '1-on-1 coaching',
    kind: 'coaching',
    description: 'A one-month throwing program with 1-on-1 coaching.',
    who: 'Baseball players and other athletes who throw as part of their sport.',
    requirements:
      'Provide your position, throwing goals and availability before the first session.',
    includes: 'Individual throwing sessions and a program for the month.',
    process:
      'Subscribe and complete the intake form. The trainer uses your answers to plan your sessions.',
    photo: 'german-shepherd-artwork',
    photoAlt: 'German shepherd in the garage artwork above the words THE GARAGE',
    status: 'live',
    monthly: 200,
    trialDays: 0,
  },
  {
    key: 'strength-training',
    name: 'Strength Training',
    audience: 'In-person coaching',
    kind: 'coaching',
    description:
      'A one-month strength program with 1-on-1 coaching for the physical demands of your sport.',
    who: 'Baseball players, athletes in any sport and people training for general strength.',
    requirements:
      'Attend in person. List your training goals, injuries and available session times.',
    includes: 'Coached strength sessions and an individual program for the month.',
    process:
      'Complete intake after checkout. The trainer reviews your training history and schedules sessions with you.',
    photo: 'barbell-rubber-floor',
    photoAlt: 'Loaded barbell resting on the rubber garage floor',
    status: 'live',
    monthly: 300,
    trialDays: 0,
  },
  {
    key: 'remote-coaching',
    name: 'Remote Training 1-on-1',
    audience: 'Remote coaching',
    kind: 'coaching',
    description:
      'An individualised program built by the trainer, plus direct contact with the trainer.',
    who: 'Athletes and general strength trainees who want direct coaching.',
    requirements:
      'Provide your availability and available equipment. Report completed sessions at check-ins.',
    includes: 'An individualised program and direct check-ins with the trainer.',
    process: 'Complete intake after checkout. Agree on a check-in schedule with the trainer.',
    photo: 'squat-rack',
    photoAlt: 'Power rack in front of an American flag',
    status: 'live',
    monthly: 200,
    trialDays: 0,
  },
  {
    key: 'training',
    name: 'Remote Training',
    audience: 'Online',
    kind: 'app',
    description:
      'An individualised program built by the trainer. No direct contact with the trainer.',
    who: 'Athletes who want to follow a program independently.',
    requirements:
      'App access requires a sign-in email and an active subscription or access granted by the trainer.',
    includes: 'Access to your individualised program in the app.',
    process: 'Once your subscription is active, open the app from your dashboard.',
    photo: 'belt-squat',
    photoAlt: 'Belt squat platform with a yellow strap resting on the deck',
    status: visibility('TRAINING_STATUS', 'waitlist'),
    monthly: 150,
    trialDays: 0,
    destination: process.env.TRAINING_APP_URL || 'http://localhost:4100',
  },
  {
    key: 'coach-db',
    name: 'Coach Database',
    audience: 'For coaches',
    kind: 'app',
    description:
      'A tool for coaches to store their own athletes’ assessment data and run statistical analysis on it.',
    who: 'Coaches who assess their own athletes.',
    requirements: 'Enter or import your own athletes’ assessment data.',
    includes: 'Data storage and statistical analysis of your own assessment data.',
    process:
      'Subscribe here. You will receive a database invitation by email. Accept it and open Coach Database from your dashboard.',
    photo: 'garage-interior',
    photoAlt: 'Wide view of the garage gym with racks, benches and a wall-mounted chalkboard',
    status: visibility('COACH_DB_STATUS', 'live'),
    monthly: 100,
    trialDays: 0,
    destination: '/open/coach-db',
    get connector() {
      return coachConnectorMode()
    },
  },
]
export function priceEnv(key: string, interval: string) {
  return 'STRIPE_PRICE_' + key.toUpperCase().replaceAll('-', '_') + '_' + interval.toUpperCase()
}
export function plansFor(p: ProductDefinition) {
  const interval = 'month' as const
  return [
    {
      id: p.key + '-month',
      productKey: p.key,
      interval,
      trialDays: p.trialDays,
      amount: p.monthly,
      stripePriceId: process.env[priceEnv(p.key, interval)] || null,
    },
  ]
}
