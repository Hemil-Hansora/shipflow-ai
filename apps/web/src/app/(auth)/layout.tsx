import { Rocket } from 'lucide-react';
import Link from 'next/link';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="bg-muted/40 flex min-h-screen flex-col items-center justify-center gap-6 px-6 py-12">
      <Link href="/" className="flex items-center gap-2 text-lg font-semibold">
        <Rocket className="text-primary size-5" /> ShipFlow AI
      </Link>
      {children}
    </main>
  );
}
