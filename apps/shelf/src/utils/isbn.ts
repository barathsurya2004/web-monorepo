/**
 * ISBN-10 and ISBN-13 detection, cleaning, validation, and conversion helpers.
 */

export function cleanIsbn(raw: string): string {
  return raw.replace(/[\s\-_]/g, '').toUpperCase();
}

export function isValidIsbn10(raw: string): boolean {
  const cleaned = cleanIsbn(raw);
  if (!/^\d{9}[\dX]$/.test(cleaned)) return false;

  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = cleaned[i];
    const val = ch === 'X' ? 10 : Number(ch);
    sum += val * (10 - i);
  }
  return sum % 11 === 0;
}

export function isValidIsbn13(raw: string): boolean {
  const cleaned = cleanIsbn(raw);
  if (!/^(978|979)\d{10}$/.test(cleaned)) return false;

  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(cleaned[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return checkDigit === Number(cleaned[12]);
}

/**
 * Returns normalized ISBN string if input looks like an ISBN-10 or ISBN-13
 * (accepting both strictly checksum-valid and standard-shaped ISBNs typed by user).
 */
export function detectIsbnQuery(input: string): string | null {
  const trimmed = input.trim().replace(/^isbn[:\s]*/i, '');
  const cleaned = cleanIsbn(trimmed);
  if (isValidIsbn13(cleaned) || isValidIsbn10(cleaned)) {
    return cleaned;
  }
  // Allow 13-digit 978/979 or 10-digit numeric strings even if a digit was mistyped slightly during search
  if (/^(978|979)\d{10}$/.test(cleaned) || /^\d{9}[\dX]$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

export function isbn10To13(isbn10: string): string | null {
  const cleaned = cleanIsbn(isbn10);
  if (!/^\d{9}[\dX]$/.test(cleaned)) return null;
  const core = '978' + cleaned.slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(core[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return core + String(check);
}

export function formatIsbn(isbn?: string): string {
  if (!isbn) return '';
  const cleaned = cleanIsbn(isbn);
  if (cleaned.length === 13) {
    return `${cleaned.slice(0, 3)}-${cleaned.slice(3, 4)}-${cleaned.slice(4, 9)}-${cleaned.slice(9, 12)}-${cleaned.slice(12)}`;
  }
  return cleaned;
}

export function getOpenLibraryCoverUrl(isbnOrCoverId: string | number, size: 'S' | 'M' | 'L' = 'L'): string {
  if (typeof isbnOrCoverId === 'number') {
    return `https://covers.openlibrary.org/b/id/${isbnOrCoverId}-${size}.jpg?default=false`;
  }
  return `https://covers.openlibrary.org/b/isbn/${cleanIsbn(isbnOrCoverId)}-${size}.jpg?default=false`;
}
