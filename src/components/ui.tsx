import Link from 'next/link'
import type { ReactNode } from 'react'
import Image from 'next/image'
import { brand } from '@/content/brand'
import { products, type ProductDefinition } from '@/products.config'

export function Wordmark() {
  return (
    <span className="wordmark">
      {brand.name}
      <small>{brand.tagline}</small>
    </span>
  )
}

export function BrandPhoto({
  name,
  alt,
  priority = false,
}: {
  name: string
  alt: string
  priority?: boolean
}) {
  return (
    <Image
      src={'/brand/photos/' + name + '.webp'}
      alt={alt}
      width={name === 'german-shepherd-artwork' ? 1024 : 1600}
      height={name === 'garage-interior' ? 1200 : name === 'german-shepherd-artwork' ? 1536 : 2133}
      priority={priority}
      className="brand-photo"
      sizes="(max-width: 680px) 100vw, 55vw"
    />
  )
}

export function ProductPhoto({
  product,
  priority = false,
}: {
  product: ProductDefinition
  priority?: boolean
}) {
  return (
    <Image
      className="product-photo"
      src={'/brand/photos/products/' + product.photo + '.webp'}
      alt={product.photoAlt}
      width={800}
      height={900}
      priority={priority}
      sizes="(max-width: 680px) 100vw, (max-width: 1200px) 45vw, 540px"
    />
  )
}

export function RemoteComparison({ productKeys }: { productKeys: string[] }) {
  if (productKeys.includes('training') && productKeys.includes('remote-coaching'))
    return <p>{brand.remoteComparison}</p>
  return null
}

export function ProgramList({ heading: Heading = 'h2' }: { heading?: 'h2' | 'h3' }) {
  const visible = products.filter((p) => p.status !== 'hidden')
  return (
    <div className="program-list">
      <RemoteComparison productKeys={visible.map((p) => p.key)} />
      {visible.map((p) => (
        <article className="program-row" key={p.key}>
          <ProductPhoto product={p} />
          <div>
            <p className="eyebrow">{p.audience}</p>
            <Heading>
              <Link href={'/products/' + p.key}>{p.name}</Link>
            </Heading>
          </div>
          <p>{p.description}</p>
          <div className="program-price">
            {p.status === 'waitlist' && <p>Coming soon</p>}
            <strong>${p.monthly}</strong> / month
            <Link className="textlink" href={'/products/' + p.key}>
              {p.status === 'waitlist' ? 'Join waitlist' : 'View details'}
            </Link>
          </div>
        </article>
      ))}
    </div>
  )
}
export function Shell({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: string
  title: string
  description?: string
  children?: ReactNode
}) {
  return (
    <div className="wrap inner">
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1 className="display">{title}</h1>
      {description && <p className="lede">{description}</p>}
      {children}
    </div>
  )
}
export function ActionLink({
  href,
  children,
  secondary = false,
}: {
  href: string
  children: ReactNode
  secondary?: boolean
}) {
  return (
    <Link href={href} className={secondary ? 'btn secondary' : 'btn'}>
      {children}
    </Link>
  )
}
export function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="notice">
      {children}
    </p>
  )
}
