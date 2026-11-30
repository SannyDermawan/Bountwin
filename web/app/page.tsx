import { Footer } from "@/components/footer";
import { Hero } from "@/components/landing/hero";
import { SiteNav } from "@/components/landing/nav";
import { Checks, ClosingCta, ContractSection, EdgeCases, Faq, Guarantees, HowItWorks, Proof } from "@/components/landing/sections";
import { Showcase } from "@/components/landing/showcase";

export default function Landing() {
  return (
    <>
      <SiteNav />
      <main className="overflow-x-clip">
        <Hero />
        <Showcase />
        <Guarantees />
        <Checks />
        <HowItWorks />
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
