import { ApiError, CSRF_HEADERS } from './client';

/** Who the monolith's session belongs to. */
export interface User {
  id: string;
  role: 'customer' | 'staff';
}

/** `null` when nobody is logged in. */
export async function fetchMe(): Promise<User | null> {
  const response = await fetch('/auth/me');
  if (response.status === 401) return null;
  if (!response.ok) throw new ApiError(response.status, undefined);
  return (await response.json()) as User;
}

export async function logIn(userId: string): Promise<User> {
  const response = await fetch('/auth/login', {
    method: 'POST',
    headers: { ...CSRF_HEADERS, 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId }),
  });
  if (!response.ok) throw new ApiError(response.status, undefined);
  return (await response.json()) as User;
}

export async function logOut(): Promise<void> {
  const response = await fetch('/auth/logout', {
    method: 'POST',
    headers: CSRF_HEADERS,
  });
  if (!response.ok) throw new ApiError(response.status, undefined);
}
