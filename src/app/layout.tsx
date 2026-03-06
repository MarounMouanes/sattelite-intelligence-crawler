import type { Metadata } from 'next';
import './globals.css';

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
        {/* Sidebar Navigation */}
        <div className="flex min-h-screen">
          <nav className="fixed left-0 top-0 z-50 flex h-screen w-56 flex-col border-r border-slate-700 bg-slate-900 px-3 py-4">
            {/* Logo */}
            <div className="mb-8 px-2">
              <h1 className="text-lg font-bold text-white">
                <span className="text-blue-500">SAT</span>Intel
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">Satellite Intelligence</p>
            </div>

            {/* Nav Links */}
            <div className="flex flex-col gap-1">
              <NavLink href="/" icon="📊" label="Dashboard" />
              <NavLink href="/satellites" icon="🛰️" label="Satellites" />
              <NavLink href="/map" icon="🗺️" label="Footprint Map" />
              <NavLink href="/crawl" icon="🔄" label="Data Crawler" />
            </div>

            {/* Export section at bottom */}
            <div className="mt-auto border-t border-slate-700 pt-4">
              <p className="px-2 text-xs font-medium uppercase text-slate-500 mb-2">Export</p>
              <a
                href="/api/export?format=excel&type=all&eol=true"
                className="flex items-center gap-2 rounded-md px-2 py-2 text-sm text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                📥 Download Excel
              </a>
              <a
                href="/api/export?format=csv&type=satellites"
                className="flex items-center gap-2 rounded-md px-2 py-2 text-sm text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                📄 Download CSV
              </a>
            </div>
          </nav>

          {/* Main Content */}
          <main className="ml-56 flex-1 p-6">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}

function NavLink({ href, icon, label }: { href: string; icon: string; label: string }) {
  return (
    <a
      href={href}
      className="flex items-center gap-3 rounded-md px-2 py-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
    >
      <span className="text-base">{icon}</span>
      {label}
    </a>
  );
}
