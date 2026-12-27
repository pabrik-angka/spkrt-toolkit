/// <reference types="vite/client" />

declare const __APP_VERSION__: string;

interface Window {
  __WB_MANIFEST?: Array<string | { url: string; revision: string | null }>;
}
