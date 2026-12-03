import { loadEnv, defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  if (mode === "production" && (!env.VITE_SUPABASE_URL?.trim() || !env.VITE_SUPABASE_ANON_KEY?.trim())) {
    throw new Error("Production builds require VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.");
  }

  return {
    clearScreen: false,
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        "/api/supabase": {
          target: env.VITE_SUPABASE_URL || "https://xkdkiznlmasseskakjkd.supabase.co",
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/supabase/, ""),
        },
      },
    },
  };
});
