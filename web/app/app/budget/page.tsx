import type { Metadata } from "next";
import { BudgetPage } from "@/components/budget-page";

export const metadata: Metadata = { title: "Budget" };

export default function Budget() {
  return <BudgetPage />;
}
