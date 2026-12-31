const INVITE_CODE_REGEX = /^[A-Z0-9]{4}$/;
const JOIN_PATH_REGEX = /^\/join\/([a-zA-Z0-9]{4})\/?$/;

export function normalizeInviteCode(
  raw: string | null | undefined,
): string | null {
  if (!raw) {
    return null;
  }
  const cleaned = raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return INVITE_CODE_REGEX.test(cleaned) ? cleaned : null;
}

export function getInviteCodeFromUrl(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const params = new URLSearchParams(window.location.search);
  const queryCode = normalizeInviteCode(params.get('room') ?? params.get('code'));
  if (queryCode) {
    return queryCode;
  }

  const pathMatch = window.location.pathname.match(JOIN_PATH_REGEX);
  if (pathMatch?.[1]) {
    return normalizeInviteCode(pathMatch[1]);
  }

  return null;
}

export function buildRoomInviteUrl(roomCode: string): string {
  const normalized = roomCode.trim().toUpperCase();
  return `${window.location.origin}/?room=${encodeURIComponent(normalized)}`;
}

export function clearInviteCodeFromUrl(): void {
  if (typeof window === 'undefined') {
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const hasInviteParam = params.has('room') || params.has('code');
  const hasJoinPath = JOIN_PATH_REGEX.test(window.location.pathname);

  if (hasInviteParam || hasJoinPath) {
    window.history.replaceState(null, '', '/');
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy (e.g. non-HTTPS local LAN IP)
    }
  }

  if (typeof document === 'undefined') {
    return false;
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}
