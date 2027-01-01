// Tipe inti fitur Scan Dokumen: baris tabel hasil baca dan calon kode.
import type { formatPageBadge } from "../../../lib/format.ts";
import type { KomoditasRow, KualitasItem } from "../../../services/db/db.ts";

export type PageBadge = ReturnType<typeof formatPageBadge>;

export type Candidate = {
  kode: string;
  nama: string;
  namaKual: string;
  lk: PageBadge;
  s: PageBadge;
  score: number;
  exact: boolean;
};

export type TextField =
  | "no" | "jenis" | "kualitas" | "jumlah" | "nilai" | "cara" | "pasar"
  | "tgl" | "harga" | "kodeTerbaca";
export type CodeChoice = {
  kode: string | null;
  lk: PageBadge | null;
  s: PageBadge | null;
  nama?: string;
  namaKual?: string;
};
export type ScanSource = "hr" | "bl";
export type ScanRow = Record<TextField, string> & CodeChoice & {
  candidates: Candidate[];
  masterNama: string;
  masterKual: string;
  detectedSource: ScanSource | null;
};

export type SaveTargetRtSummary = {
  nomorRt: number;
  blocked: boolean;
  hariRows: Partial<Record<number, number>>;
  bulanLembar: Partial<Record<number, number>>;
};
export type SaveScanInput = {
  nomorRt: number;
  source: ScanSource;
  hari?: number;
  bulan?: number;
  mode: "append" | "replace";
  rows: ScanRow[];
};
export type SaveScanContext = {
  triwulan: number;
  rts: SaveTargetRtSummary[];
  save(input: SaveScanInput): Promise<{ ok: true } | { ok: false; reason: string }>;
};

export type MatchRow = KomoditasRow & { matchedKualitas?: KualitasItem[] };
export type MatchDb = {
  search(term: string, limit: number): Promise<MatchRow[]>;
  getKualitas(komoditasId: number): Promise<Pick<KualitasItem, "kode_kual" | "nama_kual">[]>;
};

import type { CropRect } from "../../../lib/crop-math.ts";
export type { CropRect };
