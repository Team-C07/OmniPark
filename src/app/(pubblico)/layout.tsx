// Pagine pubbliche (OMP-57): accesso, registrazione e accesso negato, in una colonna stretta.
// Dalla OMP-68 l'intestazione ha lo stesso aspetto di quella delle aree (MenuUtente), con il logo
// decorativo accanto al nome. Dalla OMP-73 logo e nome sono un link alla pagina di benvenuto «/»,
// con lo stesso aspetto (focus: la regola globale con l'alone bianco, visibile sulla testata scura).
// OMP-72 (issue #29): lo sfondo scuro sta su questo contenitore e non più su html/body con :has().
// Con cacheComponents la pagina pubblica lasciata resta nel DOM nascosta (Activity, display: none):
// il contenitore nascosto non disegna nulla, mentre :has() la trovava e scuriva anche le aree.
// L'id della main è diverso da quello delle aree, perché le due main possono coesistere nel DOM.
import Image from "next/image";
import Link from "next/link";

export default function LayoutPubblico({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col bg-linear-160/srgb from-marca-900 via-marca-700 via-60% to-foglia-400">
      <a href="#contenuto-pubblico" className="salta-al-contenuto">
        Salta al contenuto
      </a>
      <header className="border-b-4 bg-linear-to-r from-marca-900 to-marca-700 [border-image:linear-gradient(to_right,var(--color-marca-700),var(--color-foglia-400))_1]">
        <p className="mx-auto flex w-full max-w-md px-4 py-3 text-xl font-bold text-white">
          <Link href="/" className="flex items-center gap-2 rounded-lg">
            <Image src="/logo.png" alt="" width={40} height={40} className="h-10 w-10" />
            OmniPark
          </Link>
        </p>
      </header>
      <main
        id="contenuto-pubblico"
        tabIndex={-1}
        className="pagina-pubblica mx-4 my-8 flex max-w-md flex-col gap-6 rounded-2xl bg-white p-6 shadow-xl sm:mx-auto sm:w-full"
      >
        {children}
      </main>
    </div>
  );
}
