import type { Metadata } from "next";
import { PageTransition } from "@/components/page-transition";
import { MarketTool } from "@/components/tools/market-tool";
export const metadata:Metadata={title:"Mercado inteligente"};
export default function Page(){return <PageTransition><MarketTool/></PageTransition>;}
