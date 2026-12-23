import type { Metadata, Viewport } from "next";
import { RegisterServiceWorker } from "@/components/register-sw";
import { DM_Sans, Fraunces } from "next/font/google";
import "./globals.css";

const fraunces = Fraunces({
  variable: "--font-fraunces",
  weight: "600",
  subsets: ["latin"],
});

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Paint Guide",
  description: "Paint from a reference photo: the sketch, the colours and how to mix them.",
  // Added to the iPad home screen, it opens full screen like an app.
  appleWebApp: { capable: true, title: "Paint Guide", statusBarStyle: "default" },
  // A home screen shortcut keeps the icon it was added with. New art gets a new file name, so no cached copy is used.
  icons: { apple: "/icons/apple-touch-icon-plum.png" },
};

export const viewport: Viewport = { themeColor: "#F2F4F0" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${dmSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
