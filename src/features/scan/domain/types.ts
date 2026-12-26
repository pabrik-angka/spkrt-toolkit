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

export type TextField = "no" | "jenis" | "kualitas" | "jumlah" | "nilai" | "cara" | "pasar";
export type CodeChoice = { kode: string | null; lk: PageBadge | null; s: PageBadge | null };
export type ScanRow = Record<TextField, string> & CodeChoice & { candidates: Candidate[] };

export type MatchRow = KomoditasRow & { matchedKualitas?: KualitasItem[] };
export type MatchDb = {
  search(term: string, limit: number): Promise<MatchRow[]>;
  getKualitas(komoditasId: number): Promise<Pick<KualitasItem, "kode_kual" | "nama_kual">[]>;
};

import type { CropRect } from "../../../lib/crop-math.ts";
export type { CropRect };
