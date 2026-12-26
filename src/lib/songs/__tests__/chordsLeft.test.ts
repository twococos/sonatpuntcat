/**
 * Acords a l'esquerra. Execució: npx tsx src/lib/songs/__tests__/chordsLeft.test.ts
 */
import { chordsLeftHtml } from "../chordsLeft"

let failed = false
function check(ok: boolean, label: string) {
  if (!ok) {
    failed = true
    console.error(`  FALLA: ${label}`)
  }
}
const text = (h: string) => h.replace(/<[^>]*>/g, "")

const html = chordsLeftHtml(
  "<sec>Intro</sec>\n<ch>G</ch>      <ch>C</ch>\n\n<ch>Am</ch>En un <ch>F</ch>lloc\nsense acords\nfinal<ch>C</ch>     <ch>G</ch>",
  (c) => c.toLowerCase(),
)
const lines = html.split(/(?=<span class="(?:sync-line )?cl-line)/)

check(lines.length === 6, "una línia per bloc")
check(text(lines[1]) === "g  c", "només acords: seguits")
check(text(lines[3]) === "am fEn un lloc", "acords abans de la lletra")
check(/data-b="3" data-ci="2"/.test(lines[3]), "índex de l'span original")
check(lines[3].includes('En un <i data-at="2"></i>lloc'), "marca on queia l'acord")
check(lines[4].includes('<span class="cl-chords"></span>'), "columna buida per alinear")
check(text(lines[5]) === "c gfinal ", "els espais entre acords es col·lapsen")
check(!chordsLeftHtml("La la", (c) => c).includes("cl-row"), "sense acords, sense columna")

if (failed) process.exit(1)
console.log("Tots els tests passen.")
