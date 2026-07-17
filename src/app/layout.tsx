import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import { ConfigProvider, theme } from "antd";
import "./globals.css";

const inter = Inter({
  subsets: ["latin", "vietnamese"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "VWA - Real-time AI Audio Translation Hub",
  description: "High-performance, dual-channel audio translation & LiveKit client",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={`${inter.variable} h-full dark`}>
      <body className="min-h-full bg-slate-950 text-slate-100 flex flex-col antialiased">
        <AntdRegistry>
          <ConfigProvider
            theme={{
              algorithm: theme.darkAlgorithm,
              token: {
                colorPrimary: '#10b981', // Emerald primary
                colorBgBase: '#020617', // Slate 950 base background
                colorTextBase: '#f8fafc', // Slate 50 text
                borderRadius: 8,
                fontFamily: 'var(--font-inter), -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
              },
              components: {
                Card: {
                  colorBgContainer: 'rgba(15, 23, 42, 0.4)', // Translucent container
                },
                Input: {
                  colorBgContainer: '#0f172a',
                },
                Select: {
                  colorBgContainer: '#0f172a',
                },
              }
            }}
          >
            {children}
          </ConfigProvider>
        </AntdRegistry>
      </body>
    </html>
  );
}
