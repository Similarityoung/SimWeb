import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { SiteHeader } from "@/components/site/site-header";
import { ThemeProvider } from "@/components/site/theme-provider";
import { ArticleFocusManager } from "@/components/writing/article-focus-manager";
import { site } from "@/config/site";
import { projects } from "@/lib/projects/data";
import { getArticleSummaries } from "@/lib/writing/content.server";
import { ConversationProvider } from "@/app/_home/conversation-provider";
import { validateCatalog } from "@/app/_home/catalog";
import "./globals.css";

const sans = localFont({
  src: "../../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-geist-sans",
  display: "swap",
  fallback: ["Arial", "sans-serif"],
});
const mono = localFont({
  src: "../../node_modules/@fontsource/geist-mono/files/geist-mono-latin-400-normal.woff2",
  variable: "--font-geist-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: `${site.name} · Developer & notes`,
    template: `%s · ${site.name}`,
  },
  description: site.bio,
  icons: {
    icon: [
      {
        url: "/icons/icon-light.svg",
        type: "image/svg+xml",
        sizes: "any",
        media: "(prefers-color-scheme: light)",
      },
      {
        url: "/icons/icon-dark.svg",
        type: "image/svg+xml",
        sizes: "any",
        media: "(prefers-color-scheme: dark)",
      },
    ],
  },
};

export const viewport: Viewport = {
  colorScheme: "light dark",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const catalog = { projects, articles: getArticleSummaries() };
  validateCatalog(catalog);
  return (
    <html
      lang="zh-CN"
      className={`${sans.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <body lang="en">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-4 focus:z-50 focus:rounded-md focus:bg-foreground focus:px-4 focus:py-3 focus:text-body focus:text-background"
        >
          Skip to content
        </a>
        <ArticleFocusManager />
        <ThemeProvider>
          <ConversationProvider catalog={catalog}>
            <SiteHeader />
            {children}
          </ConversationProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
