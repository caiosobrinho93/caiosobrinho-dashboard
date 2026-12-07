import type { Metadata } from "next";
import { PageTransition } from "@/components/page-transition";
import { SubscriptionsTool } from "@/components/tools/subscriptions-tool";
export const metadata:Metadata={title:"Assinaturas"};
export default function Page(){return <PageTransition><SubscriptionsTool/></PageTransition>;}
