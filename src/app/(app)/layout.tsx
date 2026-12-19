import Sidebar from '@/components/layout/Sidebar';
import { Toaster } from '@/components/ui/sonner';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-[#f7f8fa] text-[#181a20]">
      <Sidebar />
      <main className="flex-1 flex flex-col min-w-0">
        <div className="flex-1 px-4 py-6 md:px-8 md:py-8 pb-24 lg:pb-12 max-w-6xl w-full mx-auto">
          {children}
        </div>
      </main>
      <Toaster richColors position="bottom-right" />
    </div>
  );
}
