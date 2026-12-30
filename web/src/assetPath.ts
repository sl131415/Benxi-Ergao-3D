/**
 * 静态资源路径：Vite base 为 './' 时返回 './xxx'，本地根路径与 GitHub Pages 子路径（/Benxi-Ergao-3D/）都能用。
 * 注意：只在浏览器运行时调用（依赖 import.meta.env.BASE_URL）。
 */
export function asset(p: string): string {
  const base = ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) || './';
  const b = base.endsWith('/') ? base : `${base}/`;
  return `${b}${p.replace(/^\//, '')}`;
}
