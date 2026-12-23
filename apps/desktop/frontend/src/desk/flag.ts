/** The emoji flag of an ISO 3166 code, or "" when the country is unknown. */
export function countryFlag(country?: string): string {
  if (!country || !/^[A-Z]{2}$/.test(country)) return "";
  return String.fromCodePoint(...[...country].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}

/** Windows has no flag emoji, so it shows the code instead. */
export function countryMark(country?: string, platform = globalThis.navigator?.userAgent ?? ""): string {
  const flag = countryFlag(country);
  return flag && /Windows/.test(platform) ? country! : flag;
}

export function countryName(country: string, locale: string): string {
  return new Intl.DisplayNames([locale], { type: "region" }).of(country) ?? country;
}
