/** African countries (freelancers must be based in Africa). ISO 3166-1 alpha-2. */
export const AFRICAN_COUNTRIES: Record<string, string> = {
  DZ: 'Algeria', AO: 'Angola', BJ: 'Benin', BW: 'Botswana', BF: 'Burkina Faso', BI: 'Burundi', CM: 'Cameroon', CV: 'Cape Verde',
  CF: 'Central African Republic', TD: 'Chad', KM: 'Comoros', CG: 'Congo', CD: 'DR Congo', CI: "Côte d'Ivoire", DJ: 'Djibouti',
  EG: 'Egypt', GQ: 'Equatorial Guinea', ER: 'Eritrea', SZ: 'Eswatini', ET: 'Ethiopia', GA: 'Gabon', GM: 'Gambia', GH: 'Ghana',
  GN: 'Guinea', GW: 'Guinea-Bissau', KE: 'Kenya', LS: 'Lesotho', LR: 'Liberia', LY: 'Libya', MG: 'Madagascar', MW: 'Malawi',
  ML: 'Mali', MR: 'Mauritania', MU: 'Mauritius', MA: 'Morocco', MZ: 'Mozambique', NA: 'Namibia', NE: 'Niger', NG: 'Nigeria',
  RW: 'Rwanda', ST: 'São Tomé and Príncipe', SN: 'Senegal', SC: 'Seychelles', SL: 'Sierra Leone', SO: 'Somalia',
  ZA: 'South Africa', SS: 'South Sudan', SD: 'Sudan', TZ: 'Tanzania', TG: 'Togo', TN: 'Tunisia', UG: 'Uganda', ZM: 'Zambia', ZW: 'Zimbabwe'
};

/** Employers may be anywhere. A starter list of common employer markets; extend as needed. */
export const OTHER_COUNTRIES: Record<string, string> = {
  AU: 'Australia', AE: 'United Arab Emirates', CA: 'Canada', DE: 'Germany', FR: 'France', IE: 'Ireland', IN: 'India',
  NL: 'Netherlands', NO: 'Norway', SA: 'Saudi Arabia', SE: 'Sweden', SG: 'Singapore', GB: 'United Kingdom', US: 'United States'
};

export const ALL_COUNTRIES = { ...AFRICAN_COUNTRIES, ...OTHER_COUNTRIES };
export const isAfrican = (code: string) => code.toUpperCase() in AFRICAN_COUNTRIES;
export const isKnownCountry = (code: string) => code.toUpperCase() in ALL_COUNTRIES;
export const countryName = (code?: string | null) => (code ? ALL_COUNTRIES[code.toUpperCase()] ?? code : '');
export const flagEmoji = (code?: string | null) =>
  code && /^[A-Za-z]{2}$/.test(code) ? String.fromCodePoint(...[...code.toUpperCase()].map((c) => 127397 + c.charCodeAt(0))) : '';
