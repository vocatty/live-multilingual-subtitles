const IPV4_REGEX = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export function isPrivateOrLocalHostname(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (host === 'localhost' || host === '::1' || host.endsWith('.local') || host.endsWith('.lan')) {
    return true;
  }

  const m = host.match(IPV4_REGEX);
  if (!m) return false;
  const [a, b, c, d] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if ([a, b, c, d].some((n) => n < 0 || n > 255)) return false;

  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 169 && b === 254) return true; // link-local
  return false;
}

export function validateCustomEndpointUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, errorKey: 'msgInvalidCustomUrl' };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, errorKey: 'msgInvalidCustomUrl' };
  }

  const isPrivateOrLocal = isPrivateOrLocalHostname(parsed.hostname);
  if (parsed.protocol === 'https:') {
    return {
      ok: true,
      originPattern: `${parsed.origin}/*`,
      isPrivateOrLocal,
    };
  }

  if (parsed.protocol === 'http:' && isPrivateOrLocal) {
    return {
      ok: true,
      originPattern: `${parsed.origin}/*`,
      isPrivateOrLocal: true,
    };
  }

  return { ok: false, errorKey: 'msgHttpsOrLocalOnly' };
}
