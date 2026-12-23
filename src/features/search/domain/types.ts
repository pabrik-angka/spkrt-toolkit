// Tipe inti fitur Cari Kode: bentuk data yang dipakai rank dan controller.
import type { createDbClient, KomoditasRow, KualitasItem, KualitasRow } from "../../../services/db/db.ts";
import type { createSyncManager, SyncStatus } from "../../../services/sync/sync.ts";
import type { formatCommodityCard } from "../../../lib/format.ts";

export type CommodityCard = ReturnType<typeof formatCommodityCard>;

export type KualitasResult = CommodityCard & {
  type: "kualitas";
  kualitas_id: number;
  kode_kual: string;
  nama_kual: string;
  kodeLengkap: string | null;
  kodeTampil: string;
};
export type KomoditasResult = CommodityCard & { type: "komoditas"; matchedKualitas: KualitasItem[] };
export type ResultItem = KualitasResult | KomoditasResult;

export type SearchFound = { kualitas?: KualitasRow[]; komoditas?: KomoditasRow[] };
export type ResultOptions = { resultLimit?: number; fetchLimit?: number };

type DbClient = ReturnType<typeof createDbClient>;
export type ControllerDeps = {
  syncManager: Pick<
    ReturnType<typeof createSyncManager>,
    "loadHierarchy" | "openDatabase" | "syncDatabase" | "getStatus" | "subscribe"
  >;
  dbClient: Pick<
    DbClient,
    "isReady" | "getMeta" | "init" | "reload" | "searchCandidates" | "listByKelas" | "getKualitas"
  >;
  resultLimit?: number;
  fetchLimit?: number;
};

export type KualitasDetail = {
  item: CommodityCard;
  state: "loading" | "ready" | "error";
  kualitas: KualitasItem[];
  error: string | null;
};

type LoadState = "idle" | "loading" | "ready" | "error";

export type SearchState = {
  hierarchyState: LoadState;
  hierarchyError: string | null;
  currentKode: string | null;
  breadcrumbs: { kode: string; [key: string]: unknown }[];
  nodes: CommodityCard[];
  komoditasState: LoadState;
  komoditasError: string | null;
  komoditasItems: CommodityCard[];
  query: string;
  searchState: LoadState;
  searchError: string | null;
  results: ResultItem[];
  resultsTruncated: boolean;
  dbError: string | null;
  sync: SyncStatus;
  detail: KualitasDetail | null;
};
export type SearchSnapshot = SearchState & { dbReady: boolean };
