export const API_ORIGIN = import.meta.env.DEV ? 'http://127.0.0.1:3001' : '';
export function mediaUrl(url: string | null | undefined) { return url?.startsWith('/api/') ? API_ORIGIN + url : url || ''; }
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(API_ORIGIN + path, { ...options, signal: controller.signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || '服务暂时无法连接，请稍后重试。');
    return data as T;
  } catch(error) {
    if (error instanceof TypeError || (error instanceof Error && error.name === 'AbortError')) throw new Error('暂时连接不上本地服务，已保存的任务不会丢失。连接恢复后可从历史记录继续查看。');
    throw error;
  } finally { window.clearTimeout(timeout); }
}
