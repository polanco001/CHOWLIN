import React, { createContext, useContext } from "react";

export type Theme = {
  background: string;
  textDark: string;
  textGray: string;
  textLight: string;
  primary: string;
  card: string;
  border: string;
  hairline: string;
  surfaceMuted: string;
  primarySoft: string;
};

const lightTheme: Theme = {
  background: "#FFFFFF", // Clean white background
  textDark: "#111111", // Dark black text
  textGray: "#60646C", // Grey text for secondary info
  textLight: "#888888", // Lighter grey
  primary: "#0C513F", // Chowlin Green
  card: "#FFFFFF", // White cards
  border: "#E0E1E6", // Light grey borders
  hairline: "#F0F0F3", // Very light lines
  surfaceMuted: "#F9F9F9", // Light grey backgrounds for images
  primarySoft: "#E8F0EE",
};

const ThemeContext = createContext<{ theme: Theme }>({ theme: lightTheme });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <ThemeContext.Provider value={{ theme: lightTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
