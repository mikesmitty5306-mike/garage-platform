import { ActionLink, BrandPhoto, ProgramList } from '@/components/ui'
import { brand } from '@/content/brand'
import Link from 'next/link'
export default function Home() {
  return (
    <>
      <section className="home-hero">
        <div className="hero-text">
          <p className="eyebrow">In-person and remote coaching</p>
          <h1>
            Baseball
            <br />
            training
          </h1>
          <p>{brand.audience}</p>
          <ActionLink href="/products">View programs</ActionLink>
          <Link className="coach-line" href="/about">
            About the trainer
          </Link>
        </div>
        <div className="hero-photo">
          <BrandPhoto
            name="garage-interior"
            alt="View through the open garage door toward the rack, benches and free weights"
            priority
          />
        </div>
      </section>
      <section className="wrap audience">
        <div className="section-head">
          <h2>Programs and subscriptions</h2>
          <Link className="textlink" href="/pricing">
            View pricing
          </Link>
        </div>
        <ProgramList heading="h3" />
      </section>
    </>
  )
}
