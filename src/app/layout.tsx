import type { Metadata } from 'next';
import './globals.css';
import Sidebar from '@/components/Sidebar';
import { QueryProvider } from '@/lib/queryClient';

export const metadata: Metadata = {
  title: 'Satellite Intelligence Platform',
  description: 'GEO Satellite EOL tracking, customer intelligence, and ground station optimization',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-slate-900">
        <QueryProvider>
          <div className="flex min-h-screen">
            <Sidebar />
            <main className="ml-56 flex-1 p-6">
              {children}
            </main>
          </div>
        </QueryProvider>
      </body>
    </html>
  );
}
