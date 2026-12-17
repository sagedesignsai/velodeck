import type { Metadata } from 'next';
import NextTopLoader from 'nextjs-toploader';
import { ThemeProvider } from '@/components/ThemeProvider';
import { TooltipProvider } from '@velodeck/ui/components/tooltip';
import './globals.css';

export const metadata: Metadata = {
  title: 'VeloDeck — Agentic AI MIDI Studio & DAW Co-Producer',
  description:
    'From vibe to DAW-ready MIDI in one flight. Built for FL Studio, FL Studio Mobile, and GarageBand.',
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >
          <TooltipProvider>
            <NextTopLoader color="#22C55E" height={2} showSpinner={false} />
            {children}
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
