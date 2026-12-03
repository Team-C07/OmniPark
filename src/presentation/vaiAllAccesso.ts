// Ritorno alla pagina di accesso con sessione scaduta o uscita (OMP-59). Caricamento completo e non
// router.replace: con cacheComponents Next conserva le pagine visitate con <Activity> e il loro
// stato (node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md); dopo l'uscita o la
// scadenza non deve restare nulla dell'utente precedente. replace: «Indietro» non riporta alla
// pagina protetta. Dalla OMP-73 l'uscita (senza ritorno) porta alla pagina di benvenuto «/».
import { indirizzoDiAccesso } from "./logica/navigazione.ts";

/** Con `ritorno` torna lì dopo il nuovo accesso (?da=); senza (uscita), pagina di benvenuto «/». */
export function vaiAllAccesso(ritorno?: string): void {
  window.location.replace(ritorno === undefined ? "/" : indirizzoDiAccesso(ritorno));
}
