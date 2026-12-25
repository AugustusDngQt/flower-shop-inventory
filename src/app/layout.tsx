import type { Metadata } from "next";
import { Be_Vietnam_Pro, JetBrains_Mono, Lora } from "next/font/google";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  variable: "--font-app-sans",
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
});

const lora = Lora({
  variable: "--font-app-serif",
  subsets: ["vietnamese", "latin"],
  weight: ["500", "600"],
  style: ["normal", "italic"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-app-mono",
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "JangMi Flower Boutique | Quản lý cửa hàng",
  description: "Không gian quản lý cửa hàng hoa JangMi Flower Boutique với giao diện màu sắc tùy chỉnh.",
};

const STRIP_EXTENSION_ATTRS_SCRIPT = `(function(){var a='bis_skin_checked';function s(r){if(!r||r.nodeType!==1)return;if(r.hasAttribute(a))r.removeAttribute(a);var n=r.querySelectorAll('['+a+']');for(var i=0;i<n.length;i++)n[i].removeAttribute(a);}s(document.documentElement);if(typeof MutationObserver!=='function')return;var o=new MutationObserver(function(ms){for(var i=0;i<ms.length;i++){var m=ms[i];if(m.type==='attributes'&&m.target&&m.target.nodeType===1){m.target.removeAttribute(a);}else if(m.type==='childList'){for(var j=0;j<m.addedNodes.length;j++)s(m.addedNodes[j]);}}});o.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:[a]});window.addEventListener('load',function(){setTimeout(function(){o.disconnect();},5000);},{once:true});})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      className={`${beVietnamPro.variable} ${lora.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <head>
        <script
          id="strip-extension-attrs"
          dangerouslySetInnerHTML={{ __html: STRIP_EXTENSION_ATTRS_SCRIPT }}
        />
      </head>
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <ThemeProvider>
          <TooltipProvider>{children}</TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
