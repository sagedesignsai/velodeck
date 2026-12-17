import type { Metadata } from 'next';
import './globals.css';
import { Inter, Nunito_Sans } from "next/font/google";
import { cn } from "@velodeck/ui/lib/utils";

const nunitoSansHeading = Nunito_Sans({subsets:['latin'],variable:'--font-heading'});

const inter = Inter({subsets:['latin'],variable:'--font-sans'});

export const metadata: Metadata = {
  title: 'VeloDeck — Agentic AI MIDI Studio & DAW Co-Producer',
  description:
    'From vibe to DAW-ready MIDI in one flight. Built for FL Studio, FL Studio Mobile, and GarageBand.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={cn("dark", "font-sans", inter.variable, nunitoSansHeading.variable)}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
