import { BadGatewayException, ServiceUnavailableException } from '@nestjs/common';

export function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new ServiceUnavailableException(name + ' is not configured.');
  return value;
}

export async function providerJson<T>(name: string, url: string | URL, init: RequestInit = {}): Promise<T> {
  try {
    const response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('Non-success response.');
    return await response.json() as T;
  } catch {
    throw new BadGatewayException(name + ' could not complete the request.');
  }
}
