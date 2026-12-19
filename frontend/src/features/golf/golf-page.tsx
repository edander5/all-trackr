import { Card } from '@/components/ui/card'

export default function GolfPage() {
  return (
    <>
      <header className="page-header">
        <h1>Golf<span aria-hidden="true">.</span></h1>
      </header>
      <Card className="module-card">
        <h2>Scorecards</h2>
        <p>Course setup and scoring for 9- and 18-hole rounds are coming soon.</p>
      </Card>
    </>
  )
}
