// Navigator tree hierarki `data/hierarchy.json` (T-008, D-010 butir 7).
// Modul murni: tanpa import, tanpa DOM. Tree diindeks sekali sehingga cari node, anak,
// dan breadcrumb berjalan O(1).

/**
 * @param {{items: object[]}} hierarchyDoc dokumen `hierarchy.json` (tidak diubah)
 */
export function createHierarchyNavigator(hierarchyDoc) {
  const roots = Array.isArray(hierarchyDoc?.items) ? hierarchyDoc.items : [];
  // kode -> { node, trail } dengan trail = node dari akar sampai node itu sendiri.
  const index = new Map();

  const walk = (nodes, parentTrail) => {
    for (const node of nodes) {
      const trail = [...parentTrail, node];
      index.set(node.kode, { node, trail });
      walk(node.children ?? [], trail);
    }
  };
  walk(roots, []);

  const entry = (kode) =>
    kode === null || kode === undefined ? undefined : index.get(kode);

  return {
    getRoots() {
      return [...roots];
    },
    getNode(kode) {
      return entry(kode)?.node ?? null;
    },
    getChildren(kode) {
      return [...(entry(kode)?.node.children ?? [])];
    },
    getBreadcrumbs(kode) {
      return [...(entry(kode)?.trail ?? [])];
    },
  };
}
