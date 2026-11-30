// Membres sans accès aux chiffres (Evan, en alternance : il organise les tâches et le planning).
// Le serveur ne leur envoie aucun montant, et leurs enregistrements ne peuvent ni lire ni modifier ces champs.

export const SANS_CHIFFRES = new Set(['evan']);
export const sansChiffres = (userId) => SANS_CHIFFRES.has(String(userId || '').toLowerCase());

/** Champs financiers, par collection. */
const CHAMPS = {
  missions: ['montant', 'acompte', 'paiement', 'devis', 'contrat', 'commissions', 'facture'],
  vehicules: ['tarifJour', 'tarifSemaine', 'loyerMois', 'chargesMois', 'prixAchat', 'caution'],
  services: ['tarif', 'prix'],
  partenaires: ['commission', 'tarif'],
  clients: ['ca', 'totalDepense'],
};

/** Copie d'une fiche sans ses champs financiers (et sans le coût des entrées du journal d'un véhicule). */
export function masquer(col, doc) {
  const champs = CHAMPS[col];
  if (!champs || !doc) return doc;
  const out = { ...doc };
  for (const k of champs) delete out[k];
  if (col === 'vehicules' && Array.isArray(out.journal)) out.journal = out.journal.map((j) => (j && typeof j === 'object' ? (({ cout, montant, ...r }) => r)(j) : j));
  return out;
}

/**
 * Avant d'enregistrer la fiche d'un membre sans chiffres : on remet les champs financiers déjà en base
 * (il ne les a jamais reçus, il ne doit ni les effacer ni les changer).
 */
export function preserver(col, fields, before) {
  const champs = CHAMPS[col];
  if (!champs) return fields;
  const out = { ...fields };
  for (const k of champs) {
    if (before && before[k] !== undefined) out[k] = before[k];
    else delete out[k];
  }
  if (col === 'vehicules' && Array.isArray(out.journal) && before && Array.isArray(before.journal)) {
    // Les coûts du journal restent ceux de la base, entrée par entrée (même date et même type).
    const cle = (j) => `${j && j.date}|${j && j.type}|${j && j.libelle}`;
    const anciens = new Map(before.journal.map((j) => [cle(j), j]));
    out.journal = out.journal.map((j) => {
      const a = anciens.get(cle(j));
      if (!a || !j || typeof j !== 'object') return j;
      const r = { ...j };
      if (a.cout !== undefined) r.cout = a.cout;
      if (a.montant !== undefined) r.montant = a.montant;
      return r;
    });
  }
  return out;
}
