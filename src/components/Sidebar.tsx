'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  LayoutDashboard,
  Satellite,
  Map,
  RefreshCw,
  FileSpreadsheet,
  FileText,
  Heart,
} from 'lucide-react';

const navItems = [
  { href: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { href: '/satellites', icon: Satellite, label: 'Satellites' },
  { href: '/map', icon: Map, label: 'Footprint Map' },
  { href: '/crawl', icon: RefreshCw, label: 'Data Crawler' },
];

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <nav className="fixed left-0 top-0 z-50 flex h-screen w-56 flex-col border-r border-slate-700/50 bg-slate-950 px-3 py-5">
      {/* Logo */}
      <div className="mb-8 px-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center">
            <Satellite className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="text-base font-bold text-white tracking-tight">
              <span className="text-blue-400">SAT</span>Intel
            </h1>
          </div>
        </div>
        <p className="text-[10px] text-slate-500 mt-1.5 pl-10 uppercase tracking-widest">
          Satellite Intelligence
        </p>
      </div>

      {/* Nav Links */}
      <div className="flex flex-col gap-0.5">
        {navItems.map((item) => {
          const isActive =
            item.href === '/'
              ? pathname === '/'
              : pathname.startsWith(item.href);
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
                isActive
                  ? 'bg-blue-600/15 text-blue-400 border border-blue-500/20'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Icon className={`w-[18px] h-[18px] ${isActive ? 'text-blue-400' : 'text-slate-500'}`} />
              {item.label}
            </Link>
          );
        })}
      </div>

      {/* Export section */}
      <div className="mt-auto border-t border-slate-700/50 pt-4">
        <p className="px-3 text-[10px] font-semibold uppercase text-slate-600 mb-2 tracking-wider">
          Export
        </p>
        <a
          href="/api/export?format=excel&type=all&eol=true"
          className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-slate-800/60 hover:text-slate-300 transition-colors"
        >
          <FileSpreadsheet className="w-4 h-4" />
          Download Excel
        </a>
        <a
          href="/api/export?format=csv&type=satellites"
          className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-slate-800/60 hover:text-slate-300 transition-colors"
        >
          <FileText className="w-4 h-4" />
          Download CSV
        </a>
      </div>

      {/* Footer branding */}
      <div className="mt-4 px-3 pt-3 border-t border-slate-800/50">
        <p className="text-[11px] text-slate-600 flex items-center gap-1 justify-center">
          Made with <Heart className="w-3 h-3 text-red-500 fill-red-500" /> by{' '}
          <span className="text-slate-500 font-medium">MarounCoder</span>
        </p>
      </div>
    </nav>
  );
}
