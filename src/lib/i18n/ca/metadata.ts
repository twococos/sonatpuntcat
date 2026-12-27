// Diccionari ca — metadata SEO (generateMetadata() de pàgines)

export const metadata = {
  root: {
    titleDefault: "sonat.cat — Acords i lletres en català",
    description:
      "Acords, lletres i cançoners personalitzats en català. Cerca cançons, transposa-les i crea el teu llibret en PDF.",
  },

  songs: {
    title: "Cançons — sonat.cat",
    description:
      "Catàleg complet de cançons amb acords i lletra a sonat.cat, navegable per títol o per artista.",
  },

  projecte: {
    title: "El projecte — sonat.cat",
    description:
      "Què és sonat.cat, qui hi ha al darrere i per què hem fet aquest projecte de cançons amb acords en català.",
  },

  contacte: {
    title: "Contacte — sonat.cat",
    description:
      "Contacta amb l'equip de sonat.cat per proposar cançons, reportar errors o fer suggeriments.",
  },

  artist: {
    title: (nom: string) => `${nom} — Cançons amb acords | sonat.cat`,
    descriptionSingle: (nom: string, titolCanco: string) =>
      `Acords i lletra de "${titolCanco}" de ${nom}.`,
    descriptionMultiple: (nom: string, n: number, mostra: string) =>
      `${n} cançons de ${nom} amb acords i lletra${mostra ? `: ${mostra}…` : ""}`,
    ogTitle: (nom: string) => `${nom} a sonat.cat`,
    ogDescription: (n: number) => `${n} cançons amb acords i lletra`,
    noTrobat: "Artista no trobat — sonat.cat",
  },

  song: {
    title: (titol: string, artista: string) =>
      `${titol} — ${artista} | Acords i lletra | sonat.cat`,
    descriptionFallback: (titol: string, artista: string) =>
      `Acords i lletra de "${titol}" de ${artista}. Transposició i autoscroll inclosos.`,
    ogTitle: (titol: string, artista: string) => `${titol} — ${artista}`,
    ogDescription: "Acords i lletra a sonat.cat",
    noTrobada: "Cançó no trobada — sonat.cat",
    privada: (titol: string, artista: string) => `${titol} — ${artista} (privada) | sonat.cat`,
  },
  songbook: {
    title: (titol: string, autor: string) => `${titol} — cançoner de ${autor} | sonat.cat`,
    description: (titol: string, n: number, mostra: string) =>
      `Cançoner "${titol}" amb ${n} ${n === 1 ? "cançó" : "cançons"}${mostra ? `: ${mostra}…` : ""}. Acords i lletra a sonat.cat.`,
    noTrobat: "Cançoner no trobat — sonat.cat",
  },
  songbooks: {
    title: "Cançoners — sonat.cat",
    description:
      "Cançoners públics fets per la comunitat de sonat.cat: llegeix-los, descarrega'ls en PDF o copia'ls per fer-ne el teu.",
  },
} as const
