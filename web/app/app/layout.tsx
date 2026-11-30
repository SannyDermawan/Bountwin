import { AppHeader } from "@/components/app-shell";
import { Footer } from "@/components/footer";
import { Providers } from "@/components/providers";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl px-4 pt-8 sm:px-6 sm:pt-10">{children}</main>
      <Footer />
    </Providers>
  );
}
