export function getApiOrigin(): string {
  const raw = import.meta.env.VITE_API_URL;
  return typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
}

export function getApiBaseUrl(): string {
  const origin = getApiOrigin();
  return origin ? `${origin}/api` : '/api';
}

export function getSocketUrl(): string {
  const rawSocket = import.meta.env.VITE_SOCKET_URL;
  const socketOrigin = typeof rawSocket === 'string' ? rawSocket.trim().replace(/\/+$/, '') : '';
  if (socketOrigin) return socketOrigin;
  const apiOrigin = getApiOrigin();
  return apiOrigin || '/';
}

export function resolveMediaUrl(url?: string | null): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|data:image\/|blob:)/i.test(trimmed)) {
    return trimmed;
  }
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  if (normalizedPath.startsWith('/uploads/')) {
    const origin = getApiOrigin();
    return origin ? `${origin}${normalizedPath}` : normalizedPath;
  }
  if (trimmed.startsWith('/')) {
    return trimmed;
  }
  return '';
}
