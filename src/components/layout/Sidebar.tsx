'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { UserButton } from '@clerk/nextjs';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard,
  ArrowLeftRight,
  Wallet,
  CalendarRange,
  Tag,
  BarChart3,
  Settings,
} from 'lucide-react';

const primaryNav = [
  { href: '/dashboard', label: 'Explore', shortLabel: 'Home', icon: LayoutDashboard },
  { href: '/accounts', label: 'Accounts', shortLabel: 'Accounts', icon: Wallet },
  { href: '/transactions', label: 'Ledger', shortLabel: 'Ledger', icon: ArrowLeftRight },
  { href: '/monthly-balances', label: 'Statements', shortLabel: 'Statements', icon: CalendarRange },
  { href: '/analytics', label: 'Analytics', shortLabel: 'Analytics', icon: BarChart3 },
  { href: '/categories', label: 'Categories', shortLabel: 'Tags', icon: Tag },
];

function BrandLogo() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="relative inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#f3f4f6] border border-[#e5e7eb] overflow-hidden shrink-0">
        <span className="w-4 h-4 rounded-full bg-[#00b386] -ml-1.5" />
        <span className="w-3.5 h-3.5 rounded-full bg-[#5367ff] -ml-1.5 opacity-90" />
      </span>
      <span className="text-[#181a20] font-semibold text-lg tracking-tight">Fintrack</span>
    </span>
  );
}

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <>
      {/* Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur-md border-b border-[#e5e7eb]">
        <div className="max-w-6xl mx-auto h-full px-4 md:px-8 flex items-center justify-between gap-6">
          <Link href="/dashboard" prefetch={true} className="shrink-0">
            <BrandLogo />
          </Link>

          <nav className="hidden lg:flex items-center gap-1 h-full">
            {primaryNav.map(({ href, label }) => {
              const active = pathname === href || (href !== '/' && pathname.startsWith(href));
              return (
                <Link
                  key={href}
                  href={href}
                  prefetch={true}
                  className={cn(
                    'relative h-full px-3.5 inline-flex items-center text-[13px] font-medium transition-colors',
                    active ? 'text-[#00b386]' : 'text-[#5e6472] hover:text-[#181a20]',
                  )}
                >
                  {label}
                  {active && (
                    <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-t-full bg-[#00b386]" />
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href="/categories"
              prefetch={true}
              className={cn(
                'lg:hidden inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-medium border transition-colors',
                pathname.startsWith('/categories')
                  ? 'bg-[#00b386]/10 border-[#00b386]/30 text-[#009e76]'
                  : 'bg-[#f7f8fa] border-[#e5e7eb] text-[#5e6472] hover:text-[#181a20]',
              )}
            >
              <Tag size={13} />
              <span>Categories</span>
            </Link>

            <Link
              href="/settings"
              prefetch={true}
              aria-label="Settings"
              title="Settings"
              className={cn(
                'w-8 h-8 rounded-full inline-flex items-center justify-center border transition-colors',
                pathname.startsWith('/settings')
                  ? 'bg-[#00b386]/10 border-[#00b386]/30 text-[#009e76]'
                  : 'bg-[#f7f8fa] border-[#e5e7eb] text-[#5e6472] hover:text-[#181a20]',
              )}
            >
              <Settings size={15} />
            </Link>

            <div className="pl-1 flex items-center">
              <UserButton />
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Bottom App Dock */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-[#e5e7eb] px-2 flex items-center justify-around"
      >
        {primaryNav.slice(0, 5).map(({ href, shortLabel, icon: Icon }) => {
          const active = pathname === href || (href !== '/' && pathname.startsWith(href));
          return (
            <Link
              key={href}
              href={href}
              prefetch={true}
              className={cn(
                'flex flex-col items-center justify-center gap-1 px-2.5 py-1 rounded-xl text-[10px] font-medium transition-colors min-w-14',
                active ? 'text-[#00b386]' : 'text-[#6b7280] hover:text-[#181a20]',
              )}
            >
              <Icon size={18} strokeWidth={active ? 2.2 : 1.75} />
              <span>{shortLabel}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
