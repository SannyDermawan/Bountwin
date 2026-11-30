import { Footer } from "@/components/footer";
import { Hero } from "@/components/landing/hero";
import { SiteNav } from "@/components/landing/nav";
import { Checks, ClosingCta, ContractSection, EdgeCases, Faq, Guarantees, Proof } from "@/components/landing/sections";
import { Journey } from "@/components/landing/journey";

export default function Landing() {
  return (
    <>
      <SiteNav />
      <main className="overflow-x-clip">
        <Hero />
        <Journey />
        <Guarantees />
        <Checks />
        <Proof />
        <EdgeCases />
        <ContractSection />
        <Faq />
        <ClosingCta />
      </main>
      <Footer />
    </>
  );
}
