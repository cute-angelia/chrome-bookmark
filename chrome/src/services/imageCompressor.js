function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function dataUrlToBytes(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s);
  if (!match) return null;
  const contentType = match[1].toLowerCase();
  try {
    const binary = atob(match[2].replace(/\s+/g, ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { bytes, contentType };
  } catch {
    return null;
  }
}

export async function sha256Hex(bytes) {
  const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const digest = await crypto.subtle.digest('SHA-256', input);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function encodeWebPInBrowser(sourceBytes, sourceType, maxWidth, quality) {
  if (typeof createImageBitmap !== 'function') return null;
  const blob = new Blob([sourceBytes], { type: sourceType });
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob);
    const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(bitmap, 0, 0, width, height);
      const outBlob = await canvas.convertToBlob({ type: 'image/webp', quality });
      if (outBlob?.type !== 'image/webp') return null;
      const bytes = new Uint8Array(await outBlob.arrayBuffer());
      return { bytes, contentType: 'image/webp' };
    }

    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(bitmap, 0, 0, width, height);
      const webpUrl = canvas.toDataURL('image/webp', quality);
      if (!webpUrl?.startsWith('data:image/webp;base64,')) return null;
      const parsed = dataUrlToBytes(webpUrl);
      if (parsed) return parsed;
    }
    return null;
  } catch {
    return null;
  } finally {
    bitmap?.close?.();
  }
}

export async function compressScreenshotToWebP(dataUrl, { maxWidth = 1280, quality = 0.78 } = {}) {
  const parsed = dataUrlToBytes(dataUrl);
  if (!parsed || parsed.bytes.length === 0) return null;

  let finalBytes = parsed.bytes;
  let finalType = parsed.contentType;
  let finalDataUrl = dataUrl;

  const compressed = await encodeWebPInBrowser(parsed.bytes, parsed.contentType, maxWidth, quality);
  if (compressed && compressed.bytes.length > 0) {
    finalBytes = compressed.bytes;
    finalType = compressed.contentType;
    finalDataUrl = `data:${finalType};base64,${bytesToBase64(finalBytes)}`;
  }

  const sha256 = await sha256Hex(finalBytes);
  return {
    dataUrl: finalDataUrl,
    bytes: finalBytes,
    sizeBytes: finalBytes.length,
    contentType: finalType,
    sha256
  };
}
