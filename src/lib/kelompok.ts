// src/lib/kelompok.ts — kelompok kode Dokumen HR (D-091, D-108): satu sumber untuk App dan save-guard.

// D-091: nama mengikuti data/hierarchy.json; belum tersambung ke isian (T-084).
export const KELOMPOK_LK = [
  ["011", "01.1 Makanan"],
  ["012", "01.2 Minuman yang tidak beralkohol"],
  ["013", "01.3 Minuman beralkohol"],
  ["014", "01.4 Rokok dan tembakau"],
  ["015", "01.5 Jasa pengolahan makanan dan minuman yang tidak beralkohol"],
  ["101", "10.1 Jasa pelayanan makanan dan minuman"],
] as const;
