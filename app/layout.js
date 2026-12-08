import { Analytics } from '@vercel/analytics/next';

export const metadata = {
  title: 'Waris Law Firm - Offline Case Law Library',
  description: 'Pakistani Case Law Library with Offline Access',
  manifest: '/manifest.json'
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, backgroundColor: '#f9fafb' }}>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
