/// <reference types="vite/client" />

declare const __APP_VERSION__: string;

interface Window {
  __WB_MANIFEST?: Array<string | { url: string; revision: string | null }>;
}

// Deklarasi tipe untuk sqlite-wasm yang dimuat dari CDN (dipakai src/services/db/db-worker.ts).
// Hanya bagian API yang dipakai; versi harus sama dengan URL di worker.
declare module "https://cdn.jsdelivr.net/npm/@sqlite.org/sqlite-wasm@3.46.1-build4/sqlite-wasm/jswasm/sqlite3.mjs" {
  export interface Database {
    readonly pointer: number;
    exec(
      options:
        | string
        | { sql: string; bind?: unknown[]; rowMode: "object" | "array"; returnValue: "resultRows" },
    ): unknown[];
    checkRc(rc: number): void;
    close(): void;
  }

  export interface SAHPoolUtil {
    OpfsSAHPoolDb: new (path: string) => Database;
    getFileNames(): string[];
    importDb(path: string, bytes: Uint8Array): unknown;
  }

  export interface Sqlite3Static {
    oo1: { DB: new () => Database };
    wasm: { allocFromTypedArray(bytes: Uint8Array): number };
    capi: {
      sqlite3_deserialize(
        db: number, schema: string, data: number, size: number, bufferSize: number, flags: number,
      ): number;
      SQLITE_DESERIALIZE_FREEONCLOSE: number;
    };
    installOpfsSAHPoolVfs(options: { name: string; directory: string }): Promise<SAHPoolUtil>;
  }

  export default function sqlite3InitModule(options: {
    locateFile: (file: string) => string;
    print: (...args: unknown[]) => void;
    printErr: (...args: unknown[]) => void;
  }): Promise<Sqlite3Static>;
}
