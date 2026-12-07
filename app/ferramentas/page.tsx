import type { Metadata } from "next";
import { PageTransition } from "@/components/page-transition";
import { ToolsHub } from "@/components/tools/tools-hub";
export const metadata:Metadata={title:"Ferramentas"};
export default function Page(){return <PageTransition><ToolsHub/></PageTransition>;}
