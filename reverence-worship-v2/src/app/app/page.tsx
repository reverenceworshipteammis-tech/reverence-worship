import type { Metadata } from "next";
import { MobileAppClient } from "@/components/mobile-app-client";

export const metadata: Metadata = {
  title: "Reverence App",
  description: "The Reverence Worship Team member app.",
};

export default function MobileAppPage() {
  return <MobileAppClient />;
}
