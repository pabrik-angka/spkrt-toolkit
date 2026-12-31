// src/features/lembar/domain/types.ts — tipe bersama Lembar Bantu (hanya tipe, tanpa kode jalan).

export type ArtColumn = `k${number}`;
export type ArtCell = number | "?" | null;
export type ArtRow = Record<ArtColumn, ArtCell>;

export type RtDoc = {
  id: string;
  tahun: number;
  triwulan: number;
  nomorRt: string;
  art: ArtRow[];
  dicek: string[];
  dibuat: string;
  diubah: string;
};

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
