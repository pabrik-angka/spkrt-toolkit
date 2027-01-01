// src/features/lembar/domain/types.ts — tipe bersama Lembar Bantu (hanya tipe, tanpa kode jalan).

export type ArtColumn = `k${number}`;
export type ArtCell = number | "?" | null;
export type ArtRow = Record<ArtColumn, ArtCell>;

export type BulanBl = 1 | 2;
export type BlCell = number | "?" | null;

export type BlRow = {
  tgl: BlCell;
  no: BlCell;
  kode: string;
  nama: string;
  jumlah: BlCell;
  satuan: string;
  harga: BlCell;
  nilai: BlCell;
  cara: BlCell;
  pasar: BlCell;
};

export type BlLembar = { bulan: BulanBl; lembar: number; diubah: string; rows: BlRow[] };
/** Kunci: `<bulan>-<lembar>`. */
export type BlData = Record<string, BlLembar>;

/** Satu baris HR: hanya data komoditas dan angka, tanpa nama orang atau alamat (D-086). */
export type HrEntry = {
  kode: string | null;
  nama: string;
  namaKual: string;
  jumlah: number | null;
  satuan: string;
  nilai: number | null;
  cara: 1 | 2 | null;
  pasar: 1 | 2 | 3 | 4 | 5 | null;
};
export type Hari = 1 | 2 | 3 | 4 | 5 | 6 | 7;
/** Kunci `konversi`: `<kode>|<satuan>`; kunci `pasar`: `<kode>|<cara>`. */
export type LkData = {
  hari: Partial<Record<Hari, HrEntry[]>>;
  konversi: Record<string, number>;
  pasar: Record<string, number>;
};

export type RtDoc = {
  id: string;
  tahun: number;
  triwulan: number;
  nomorRt: string;
  art: ArtRow[];
  bl: BlData;
  lk: LkData;
  dicek: string[];
  dibuat: string;
  diubah: string;
};

export type SaveScanPayload =
  | { nomorRt: number; source: "hr"; hari: Hari; mode: "append" | "replace"; entries: HrEntry[] }
  | { nomorRt: number; source: "bl"; bulan: BulanBl; mode: "append" | "replace"; rows: BlRow[] };
export type SaveScanResult = { ok: true; id: string } | { ok: false; reason: string };

export type CompareOp = "eq" | "ne" | "gt" | "gte" | "lt" | "lte";
export type LeafOp = CompareOp | "in" | "notIn" | "filled" | "empty";

export interface Leaf {
  k: ArtColumn;
  op: LeafOp;
  value?: number | number[];
  ref?: ArtColumn;
}

export interface CountCond {
  count: Leaf;
  op: CompareOp;
  value: number;
}

export type Cond = { all: Cond[] } | { any: Cond[] } | { not: Cond } | { first: Leaf } | CountCond | Leaf;

export type Level = "error" | "warning";

export interface Rule {
  id: string;
  level: Level;
  per: "art" | "rt";
  pesan: string;
  when?: Cond;
  expect: Cond;
}

export interface RekapItem {
  id: string;
  label: string;
  untuk?: string;
  where?: Cond;
}

export interface RuleSet {
  versi: 1;
  domain: Record<string, [number, number]>;
  rules: Rule[];
  rekap: RekapItem[];
}

export interface Finding {
  key: string;
  ruleId: string;
  level: Level;
  row: number | null;
  /** Kolom tujuan saat temuan diketuk; null bila pesan aturan tidak menyebut "kolom (n)". */
  col: ArtColumn | null;
  message: string;
  dicek?: boolean;
}

/** Sel tabel ART yang dituju dari sebuah temuan. */
export interface ArtTarget {
  rtId: string;
  row: number;
  col: ArtColumn;
}
