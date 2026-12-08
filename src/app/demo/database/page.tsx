import { notFound } from 'next/navigation'
import { mockMode } from '@/lib/config'
import { Shell } from '@/components/ui'
import { products } from '@/products.config'
export default function Demo() {
  const product = products.find((p) => p.connector === 'managed-access')
  if (!mockMode() || !product) notFound()
  return (
    <Shell eyebrow="Demo resource" title={product.name} description={product.description}>
      <div className="panel narrow">
        <h2>Sample assessment</h2>
        <p>Standing long jump · Three attempts</p>
        <p>Distances: 210 cm, 215 cm and 220 cm.</p>
        <p>Mean distance: 215 cm.</p>
      </div>
    </Shell>
  )
}
