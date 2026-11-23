/**
 * Quitte l'application pour une adresse du serveur (identification). Isolée dans un module pour que les tests la remplacent :
 * `location.assign` ne se simule pas dans jsdom.
 */
export function leaveTo(url: string): void {
  window.location.assign(url);
}
