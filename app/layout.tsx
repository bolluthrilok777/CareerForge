import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';

const fontSans = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
  display: 'swap',
});

const fontHeading = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-heading',
  display: 'swap',
});

const fontMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'T-Spark | 1-on-1 Technical Interview Clearance & Placement',
  description:
    '1-on-1 technical interview clearance, ATS resume engineering, and transparent placement support for software engineers.',
  openGraph: {
    title: 'T-Spark | 1-on-1 Technical Interview Clearance & Placement',
    description:
      '1-on-1 technical interview clearance, ATS resume engineering, and transparent placement support for software engineers.',
    type: 'website',
    siteName: 'T-Spark',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`dark ${fontSans.variable} ${fontHeading.variable} ${fontMono.variable}`}>
      <body className="min-h-screen bg-black text-white antialiased flex flex-col font-sans">
        <Navbar />
        {/* Main Content Area */}
        <div className="flex-1 flex flex-col">{children}</div>
        <Footer />
      </body>
    </html>
  );
}
