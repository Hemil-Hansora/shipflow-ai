import type { Metadata } from 'next';
import { Toaster } from 'sonner';
import { TrpcProvider } from '~/trpc/client';
import './globals.css';

export const metadata: Metadata = {
  title: 'ShipFlow AI — AI-assisted product delivery',
  description:
    'ShipFlow AI takes feature requests from intake to shipped: product thinking, PRDs, tasks, AI pull request review and human approval.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-background text-foreground min-h-screen">
        <TrpcProvider>{children}</TrpcProvider>
        <Toaster position="top-right" richColors />
      </body>
    </html>
  );
}
