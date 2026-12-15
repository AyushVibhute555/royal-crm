"use client";

import type { ReactNode } from "react";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { Tooltip } from "radix-ui";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      disableTransitionOnChange
    >
      <Tooltip.Provider delayDuration={200}>
        {children}
        <Toaster richColors position="bottom-right" closeButton />
      </Tooltip.Provider>
    </ThemeProvider>
  );
}
