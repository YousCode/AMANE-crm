/* Devis modèle D-2026-0003 (« Création d'un site internet premium & d'un CRM sur mesure ») : le contenu complet du PDF
   d'exemple fourni (public/exemples), toujours disponible dans « Reprendre un devis existant », en démo comme en production. */
import type { Devis, Mission } from '../shared';
import { devisHTML, type Data } from './rules';

export const EXEMPLE_NUMERO = 'D-2026-0003';
export const EXEMPLE_TITRE = 'Exemple — Site premium & CRM (D-2026-0003)';
/** Identifiant de la demande d'exemple des données de démo (absente en production : on montre alors l'aperçu HTML). */
export const EXEMPLE_MISSION_ID = 'm_exemple';
/** Le PDF modèle, servi par Vite sous la base de l'application (« / » en développement, « /app/ » en production). */
export const EXEMPLE_PDF = `${import.meta.env.BASE_URL || '/'}exemples/devis-exemple-D-2026-0003.pdf`;

const F = (d: string, pu: number, note: string, q = 1, u = 'forfait') => ({ d, q, u, pu, note });

export const EXEMPLE_DEVIS: Devis = {
  numero: EXEMPLE_NUMERO, statut: 'envoye', date: '2026-12-01', remise: 0, tva: 20, paiements: [],
  objet: 'Création d’un site internet premium & d’un CRM sur mesure', nature: 'Prestation de services', delai: '9 semaines', ref: 'Site + CRM', validite: 15,
  lignes: [
    { type: 'section', d: 'Cadrage & conception' },
    F('Atelier de cadrage et cahier des charges', 450, 'Réunion de lancement, parcours client, périmètre fonctionnel validé par écrit.'),
    F('Direction artistique web', 900, 'Palette, typographies, style photo, boutons et iconographie aux couleurs de la marque.'),
    F('Maquettes desktop & mobile', 1200, '8 écrans site + 5 écrans CRM, deux allers-retours de corrections inclus.'),
    { type: 'section', d: 'Site internet premium' },
    F('Développement des pages', 250, 'Accueil, Services, Catalogue, Réservation, Événements, À propos, Contact, Mentions — responsive, mobile d’abord.', 8, 'page'),
    F('Catalogue dynamique', 900, 'Fiches produits ou véhicules, galerie, filtres, gestion depuis le CRM sans toucher au code.'),
    F('Demande de devis + WhatsApp Business', 450, 'Formulaire multi-services (dates, budget, options) relié au CRM.'),
    F('Version multilingue FR · EN · AR', 900, 'Traduction intégrée, lecture de droite à gauche pour l’arabe.'),
    F('Référencement naturel', 500, 'SEO technique, données structurées, référencement local et fiche Google.'),
    F('Conformité RGPD', 250, 'Bandeau cookies, mentions légales, politique de confidentialité.'),
    { type: 'section', d: 'CRM sur mesure' },
    F('Base clients', 1200, 'Fiches, historique des prestations, préférences, statut VIP.'),
    F('Pipeline des demandes', 900, 'Vue kanban : nouvelle demande → devis envoyé → confirmé → réalisé.'),
    F('Ressources & calendrier', 1100, 'Disponibilités, réservations, blocage automatique des doubles réservations.'),
    F('Devis & factures PDF', 900, 'Génération en un clic, numérotation automatique, mentions légales, charte de la marque.'),
    F('Tableau de bord', 700, 'Chiffre d’affaires, marge par prestation, taux de transformation.'),
    F('Utilisateurs & rôles', 350, '3 comptes : administrateur, marketing, lecture seule.'),
    F('Connexion site → CRM', 400, 'Création automatique des demandes et alertes email à l’équipe.'),
    { type: 'section', d: 'Mise en ligne & accompagnement' },
    F('Recette et mise en production', 400, 'Tests iPhone, Android, ordinateur ; corrections ; mise en ligne sur votre domaine.'),
    F('Formation & guide d’utilisation', 250, 'Session de 2 h avec l’équipe + guide PDF.'),
  ],
  echeancier: [{ pct: 30, label: 'À la signature' }, { pct: 40, label: 'Validation des maquettes' }, { pct: 30, label: 'Mise en ligne' }],
  planning: [
    { quand: 'Sem. 1', quoi: 'Cadrage & cahier des charges' },
    { quand: 'Sem. 2–3', quoi: 'Direction artistique & maquettes', note: 'validation client' },
    { quand: 'Sem. 4–7', quoi: 'Développement du site' },
    { quand: 'Sem. 5–8', quoi: 'Développement du CRM' },
    { quand: 'Sem. 9', quoi: 'Recette, mise en ligne, formation' },
  ],
  inclus: ['Code source, maquettes et contenus créés, cédés au paiement intégral', 'Deux allers-retours de corrections par étape', '30 jours de garantie après mise en ligne (correction des anomalies)', 'Formation de l’équipe et guide d’utilisation'],
  exclus: ['Nom de domaine et hébergement (≈ 15 à 40 € / mois)', 'Maintenance mensuelle — sur abonnement, à partir de 99 € HT / mois', 'Shooting photo / vidéo, rédaction des textes, campagnes publicitaires'],
  conditions: 'Chaque échéance donne lieu à une facture ; le démarrage des travaux intervient à réception de l’acompte. Délais donnés à compter de l’acompte, sous réserve de la remise des contenus (textes, photos, accès) dans les temps. Toute demande hors périmètre fait l’objet d’un devis complémentaire. Amane peut citer le projet dans ses références.',
};

/** Aperçu HTML du devis exemple, sans dépendre des données (client fictif non renseigné). */
export function exempleHTML(D: Data) {
  return devisHTML(D, { id: '', titre: 'Création d’un site internet premium & d’un CRM sur mesure', statut: 'proposition', responsable: 'amel', devis: EXEMPLE_DEVIS } as Mission, 'devis');
}
/** Ouvre un document HTML dans un nouvel onglet (Blob URL libérée après une minute). */
export function openHTML(html: string) { const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60000); }
