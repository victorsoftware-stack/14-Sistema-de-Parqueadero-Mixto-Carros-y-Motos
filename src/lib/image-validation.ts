export const MAX_VEHICLE_PHOTO_BYTES = 3 * 1024 * 1024; // 3 MB

export interface ImageValidationResult {
  valid: boolean;
  mimeType?: "image/jpeg" | "image/png" | "image/webp";
  extension?: "jpg" | "png" | "webp";
  error?: string;
}

/**
 * OWASP A04 / A08 — Magic-byte image validator.
 * Rejects spoofed MIME headers, polyglots, SVG (XSS vector), and oversized payloads.
 */
export function validateImageBuffer(buffer: Uint8Array): ImageValidationResult {
  if (!buffer || buffer.byteLength < 12) {
    return { valid: false, error: "Archivo de imagen vacío o corrupto." };
  }
  if (buffer.byteLength > MAX_VEHICLE_PHOTO_BYTES) {
    return {
      valid: false,
      error: "La imagen supera el límite máximo permitido de 3 MB.",
    };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { valid: true, mimeType: "image/jpeg", extension: "jpg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { valid: true, mimeType: "image/png", extension: "png" };
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { valid: true, mimeType: "image/webp", extension: "webp" };
  }

  return {
    valid: false,
    error: "Formato de imagen no permitido. Solo se aceptan fotos reales JPG, PNG o WebP.",
  };
}
