// Navigator tree hierarki `data/hierarchy.json` (T-008, D-010 butir 7).
// Modul murni: tanpa import, tanpa DOM. Tree diindeks sekali sehingga cari node, anak,
// dan breadcrumb berjalan O(1).

export type TreeNode = { kode: string; level?: string; children?: TreeNode[]; [key: string]: unknown };

/** `hierarchyDoc`: dokumen `hierarchy.json` (tidak diubah). */
export function createHierarchyNavigator(hierarchyDoc: { items?: TreeNode[] } | null | undefined) {
  const roots = Array.isArray(hierarchyDoc?.items) ? hierarchyDoc.items : [];
  // kode -> { node, trail } dengan trail = node dari akar sampai node itu sendiri.
  const index = new Map<string, { node: TreeNode; trail: TreeNode[] }>();

  const walk = (nodes: TreeNode[], parentTrail: TreeNode[]) => {
    for (const node of nodes) {
      const trail = [...parentTrail, node];
      index.set(node.kode, { node, trail });
      walk(node.children ?? [], trail);
    }
  };
  walk(roots, []);

  const entry = (kode: string | null | undefined) =>
    kode === null || kode === undefined ? undefined : index.get(kode);

  return {
    getRoots() {
      return [...roots];
    },
    getNode(kode: string | null | undefined) {
      return entry(kode)?.node ?? null;
    },
    getChildren(kode: string | null | undefined) {
      return [...(entry(kode)?.node.children ?? [])];
    },
    getBreadcrumbs(kode: string | null | undefined) {
      return [...(entry(kode)?.trail ?? [])];
    },
  };
}
