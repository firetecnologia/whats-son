export function toJson(value: unknown): string {
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

export function fromJson<T = unknown>(value: string | null | undefined): T | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return value as unknown as T;
  }
}
