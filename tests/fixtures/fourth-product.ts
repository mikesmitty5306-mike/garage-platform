import type { ProductDefinition } from '../../src/products.config'
export const fourthProduct: ProductDefinition = {
  key: 'fourth-fixture',
  name: 'Fixture',
  kind: 'app',
  who: 'Athletes',
  requirements: 'Sign in.',
  includes: 'Online access.',
  process: 'Open from the dashboard.',
  photoAlt: 'Garage interior',
  photo: 'garage-interior',
  status: 'live',
  monthly: 11,
  trialDays: 3,
  audience: 'For athletes',
  destination: '/fixture',
  description: 'Fixture product',
}
