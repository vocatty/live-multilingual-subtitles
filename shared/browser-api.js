export function getExtensionApi(root = globalThis) {
  if (!root) return null;
  if (root.browser?.runtime) return root.browser;
  if (root.chrome?.runtime) return root.chrome;
  return null;
}

export const extApi = getExtensionApi(globalThis);
