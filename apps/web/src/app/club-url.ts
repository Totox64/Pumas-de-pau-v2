export const CLUB_LABEL = 'pumasdepau';
export const LOCAL_CLUB_URL = 'http://localhost:4200';

/**
 * Derives the club app URL from the showcase hostname, so a single build
 * serves dev, staging and prod: "club" is inserted right before the
 * `pumasdepau` label (dev.pumasdepau.x -> dev.club.pumasdepau.x,
 * pumasdepau.com -> club.pumasdepau.com). Without that label (localhost,
 * pages.dev preview), fall back to the club dev server.
 */
export function clubUrlFor(hostname: string): string {
  const labels = hostname.split('.');
  const index = labels.indexOf(CLUB_LABEL);
  if (index === -1) {
    return LOCAL_CLUB_URL;
  }
  labels.splice(index, 0, 'club');
  return `https://${labels.join('.')}`;
}
