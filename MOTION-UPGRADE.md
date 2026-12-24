# UI- und Motion-Änderung

## Navigationsbewegung zurückgenommen

Die Bewegung des passenden Fach-, Stapel- oder Prüfungsankers zwischen Liste und Zielseite wurde entfernt. Beim Seitenwechsel fliegen keine Elemente mehr quer durch den Inhalt und werden nicht mehr skaliert. Die bestehenden ruhigen Opacity-Einblendungen bleiben erhalten; Navigation und Seiteninhalt werden synchron aktualisiert.

Die drei gewünschten Referenzseiten wurden geprüft:

- [60fps.design](https://60fps.design/) — Beispiele für knappes, zustandsbezogenes Feedback geprüft. Es wurde kein Code übernommen; die vorhandenen Auswahlzustände bleiben bestehen.
- [Prompt Motion](https://prompt-motion.com/) — Prompt- und Motion-Sammlung geprüft. Keine Komponente oder Lizenz für eine direkte Integration gefunden; keine Prompts oder Medien übernommen.
- [Design Spells](https://designspells.com/spells/smooth-transitions-when-browsing-looks-on-doji) — der Übergang zwischen Ausgangs- und Zielansicht wurde geprüft. Die zuvor getestete Bewegung wurde nach dem Nutzerfeedback zurückgenommen.

## Prüfung

`npm test`, `npm run build` und `git diff --check` sind bestanden. Die Navigationstests prüfen ausdrücklich, dass passende Icons beim Wechsel und Zurückkehren weder bewegt noch skaliert werden.

Die Browser-Interaktionstests liefen für Chromium, WebKit und Firefox auf Desktop (1418 × 697), Smartphone (390 × 740) und kompakt (320 × 568). Alle Ansichten bestanden; `prefers-reduced-motion` ist in der kompakten Ansicht eingeschaltet. Keine visuellen Screenshots oder physischen Geräte wurden geprüft.
