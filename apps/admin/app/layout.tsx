import type { Metadata } from "next";
import localFont from "next/font/local";

import { messages } from "@/lib/messages";

import "./globals.css";

// DESIGN.md: Onest for every word, the same files the app ships (never system-ui as the main face).
const onest = localFont({
  src: [
    { path: "../../../node_modules/@expo-google-fonts/onest/500Medium/Onest_500Medium.ttf", weight: "500" },
    { path: "../../../node_modules/@expo-google-fonts/onest/700Bold/Onest_700Bold.ttf", weight: "700" },
  ],
  variable: "--font-onest",
  display: "swap",
});

export const metadata: Metadata = {
  title: messages.title,
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className={onest.variable}>
      <body>{children}</body>
    </html>
  );
}
