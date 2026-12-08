import { brand } from '@/content/brand'
import { Shell, BrandPhoto } from '@/components/ui'
export default function About() {
  return (
    <Shell eyebrow="About the coach" title={brand.coach} description={brand.role}>
      <div className="detail-grid">
        <div>
          <p>{brand.audience}</p>
          <h2 className="subheading">Certifications</h2>
          <ul className="credentials">
            {brand.certifications.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
        <BrandPhoto
          name="german-shepherd-artwork"
          alt={'German shepherd artwork bearing the name ' + brand.name}
        />
      </div>
    </Shell>
  )
}
