'use client'

import { useState } from 'react'
import { BrainStarsScreen } from '@/components/brain/brain-stars-screen'
import { GestureParticleScene } from '@/components/particles/gesture-particle-scene'

export default function Home() {
  const [stage, setStage] = useState<'entry' | 'stars'>('entry')

  if (stage === 'stars') {
    return <BrainStarsScreen />
  }

  return <GestureParticleScene onChargeComplete={() => setStage('stars')} />
}
