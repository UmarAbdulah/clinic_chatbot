import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FloeAI Clinic",
  description: "WhatsApp booking, reminders and waitlist for clinics",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
