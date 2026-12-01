// Identité de la maison sur les documents client : document `reglages/maison` (saisi dans Réglages),
// complété par l'identité légale de la société (AMANE AGENCY SAS) et par les variables d'environnement
// historiques (BANK_IBAN, BANK_BIC, PUBLIC_PHONE).
import { maisonInfo } from '@amane/shared';

/** Identité légale par défaut de la société (registre du commerce, Paris) : sert tant que Réglages › Documents est vide. */
export const SOCIETE = Object.freeze({
  raison: 'AMANE AGENCY SAS',
  adresse: '55 avenue Marceau, 75116 Paris',
  siren: '133 180 562',
  rcs: 'Paris',
  siret: '133 180 562 00018',
  tva: 'FR56133180562',
});

export async function getMaison(db) {
  const doc = await db.collection('reglages').findOne({ _id: 'maison', _deleted: { $ne: true } });
  return maisonInfo(doc, { ...SOCIETE, iban: process.env.BANK_IBAN, bic: process.env.BANK_BIC, tel: process.env.PUBLIC_PHONE });
}
