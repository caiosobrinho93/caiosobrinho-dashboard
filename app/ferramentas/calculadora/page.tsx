import type { Metadata } from "next";
import { PageTransition } from "@/components/page-transition";
import { FinanceCalculator } from "@/components/tools/finance-calculator";
export const metadata:Metadata={title:"Calculadora financeira"};
export default function Page(){return <PageTransition><FinanceCalculator/></PageTransition>;}
