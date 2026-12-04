/* Devis modèle D-2026-0003 (« Création d'un site internet premium & d'un CRM sur mesure ») : le contenu complet du PDF
   d'exemple fourni (public/exemples), toujours disponible dans « Reprendre un devis existant », en démo comme en production. */
import type { Devis, Mission } from '../shared';
import { devisHTML, type Data } from './rules';

/* Le contenu vient de @amane/shared (packages/shared/exemples.js), source unique partagée avec le CRM historique. */
import { EXEMPLE_DEVIS as DEVIS, EXEMPLE_NUMERO as NUMERO, EXEMPLE_TITRE as TITRE, EXEMPLE_PDF_PATH } from '../shared';

export const EXEMPLE_NUMERO = NUMERO;
export const EXEMPLE_TITRE = TITRE;
/** Identifiant de la demande d'exemple des données de démo (absente en production : on montre alors l'aperçu HTML). */
export const EXEMPLE_MISSION_ID = 'm_exemple';
/** Le PDF modèle, servi par Vite sous la base de l'application (« / » en développement, « /app/ » en production). */
export const EXEMPLE_PDF = `${import.meta.env.BASE_URL || '/'}${EXEMPLE_PDF_PATH}`;
export const EXEMPLE_DEVIS: Devis = DEVIS as Devis;

/** Aperçu HTML du devis exemple, sans dépendre des données (client fictif non renseigné). */
export function exempleHTML(D: Data) {
  return devisHTML(D, { id: '', titre: 'Création d’un site internet premium & d’un CRM sur mesure', statut: 'proposition', responsable: 'amel', devis: EXEMPLE_DEVIS } as Mission, 'devis');
}
/** Ouvre un document HTML dans un nouvel onglet (Blob URL libérée après une minute). */
export function openHTML(html: string) { const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60000); }
