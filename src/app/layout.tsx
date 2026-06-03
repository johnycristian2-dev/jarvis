import type { Metadata } from 'next'
import { Orbitron, Space_Grotesk } from 'next/font/google'
import './globals.css'

const headingFont = Orbitron({
  variable: '--font-orbitron',
  subsets: ['latin'],
  weight: ['500', '600', '700'],
})

const spaceGrotesk = Space_Grotesk({
  variable: '--font-space-grotesk',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  title: 'Cecil Brain | Digital Thought Network',
  description:
    'Futuristic 3D knowledge graph MVP inspired by a digital brain, built with Next.js and TypeScript.',
}

const monoFallback = Space_Grotesk({
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      className={`${headingFont.variable} ${spaceGrotesk.variable} ${monoFallback.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  )
}
