import { englishVerbExample, englishVerbFields } from './english-verbs.mjs';

export const importGuideExamples = [
  'dauern ((Das Konzert dauert zwei Stunden.)) = durer ((Le concert dure deux heures.))',
  'ein Sportler / eine Sportlerin ((Meine Eltern sind echte Sportler.)) = un sportif / une sportive ((Mes parents sont de vrais sportifs.))',
  'Es kostet Eintritt. ((Es kostet Eintritt.)) = l’entrée (f) est payante ((L’entrée est payante.))',
  'die Angestellten ((Die Angestellten arbeiten im Museum.)) = les employés (m pl) ((Les employés travaillent au musée.))',
  'Outfits ((Ich suche Outfits für die Ferien.)) = des tenues (f pl) ((Je cherche des tenues pour les vacances.))',
  'am Flughafen ((Wir treffen uns am Flughafen.)) = à l’aéroport (m) ((Nous nous retrouvons à l’aéroport.))',
];

export const frenchImportPrompt = `Erstelle aus dem hochgeladenen Vokabular eine Deutsch-Französisch-Liste für Lernkarten Maker. Übernimm die Einträge in der Reihenfolge der Vorlage. Schreibe genau eine Lernkarte pro Zeile.

Schreibe jede Zeile in diesem Format.
Deutscher Begriff ((Deutscher Beispielsatz.)) = Französischer Begriff ((Französischer Beispielsatz.))

Verwende genau ein Gleichheitszeichen als Trennzeichen. Schreibe auf beiden Seiten zuerst den Begriff und danach den Beispielsatz in doppelten Klammern. Übernimm einen passenden französischen Beispielsatz aus der Vorlage. Wenn keiner vorhanden ist, formuliere einen kurzen, natürlichen französischen Satz. Verwende links den dazu passenden deutschen Satz aus der Vorlage oder übersetze den französischen Satz ins Deutsche.

Kennzeichne französische Nomen bei Formen wie les, des, l’, à l’, au, du und aux sowie bei fehlendem Artikel. Setze die Angabe direkt hinter das zugehörige Nomen. Verwende (m) für maskulin Singular, (f) für feminin Singular, (m pl) für maskulin Plural oder (f pl) für feminin Plural. Übernimm vorhandene Genusangaben in dieser Schreibweise, wo eine Angabe nötig ist. Bei le, la, un und une genügt der Artikel für das jeweilige Nomen. Für Verben, Adjektive und Adverbien entfällt die Angabe.

Gib ausschliesslich die fertigen Vokabelzeilen aus. Verwende keine Stichpunkte, Nummerierung, Überschrift, Kopfzeile, Fusszeile oder Markdown-Codeblöcke. Die folgenden Zeilen zeigen das Format. Verwende für die Ausgabe die Einträge aus meiner Vorlage.

${importGuideExamples.join('\n')}`;

export const englishImportExamples = [
  'das Buch ((Ich lese ein Buch.)) = the book ((I am reading a book.))',
  'sich auf etwas freuen ((Ich freue mich auf die Ferien.)) = to look forward to something ((I’m looking forward to the holidays.))',
  'zuverlässig ((Unser Bus ist zuverlässig.)) = reliable ((Our bus is reliable.))',
];

export const englishImportPrompt = `Erstelle aus meiner Vokabelliste Deutsch-Englisch-Lernkarten für Lernkarten Maker. Behalte die Reihenfolge und die Schreibweise der englischen Einträge bei. Übernimm ganze Wendungen mit allen Präpositionen. Fehlt eine deutsche Übersetzung, wähle die Bedeutung, die zum Kontext passt.

Schreibe genau eine Karte pro Zeile mit einem einzigen Gleichheitszeichen. Links steht der deutsche Begriff, rechts der englische. Trenne gleichwertige Übersetzungen innerhalb eines Eintrags mit « / ».

Deutscher Begriff ((Deutscher Beispielsatz.)) = Englischer Begriff ((Englischer Beispielsatz.))

Übernimm den englischen Beispielsatz aus der Vorlage oder bilde einen kurzen, natürlichen Satz mit dem Eintrag. Verwende links die passende deutsche Übersetzung des Satzes. Setze beide Beispielsätze in doppelte Klammern.

Verwende nur Einträge aus meiner Liste. Gib die fertigen Zeilen ohne Titel, Aufzählungszeichen, Nummerierung oder Markdown aus. Diese Beispiele zeigen das Format.

${englishImportExamples.join('\n')}`;

export const englishVerbPrompt = `Erstelle Lernkarten nur für englische Verben aus meiner Vorlage, die mindestens eine unregelmässige Form oder eine Besonderheit in der Schreibweise haben. Auch eine Änderung nach einer normalen Rechtschreibregel zählt. Behalte die Reihenfolge der Vorlage bei und wähle die deutsche Bedeutung passend zum Kontext.

Prüfe jedes Verb in allen vier Formen. Eine einzige Abweichung genügt.
- Simple Past und Past Participle jeweils einzeln prüfen. Nimm das Verb auf, wenn eine der Formen vom unveränderten Infinitiv plus «ed» abweicht. Dazu gehören «drive → drove → driven», «cut → cut → cut», «study → studied», «love → loved» und «stop → stopped».
- -ing-Form prüfen. Jede Abweichung vom unveränderten Infinitiv plus «ing» zählt, etwa «run → running», «make → making» oder «lie → lying».
- Present Simple für he, she und it prüfen. Jede Abweichung vom unveränderten Infinitiv plus «s» zählt, etwa «she studies», «she watches», «she goes» oder «she has».
- Berücksichtige auch andere Besonderheiten wie «be → am / is / are» und abweichende Aussprache bei gleicher Schreibweise wie bei «read → read → read». Die Beispiele sind keine abschliessende Liste.

Bei mehrteiligen Verben prüfst du das Hauptverb und behältst die übrigen Bestandteile in jeder Form bei. Lass Verben ohne Besonderheiten wie «play → played → played → playing → plays» und «work → worked → worked → working → works» weg. Wenn kein Verb passt, gib keine Zeilen aus.

Schreibe pro passendem Verb genau eine Zeile mit sechs Feldern in dieser Reihenfolge.
Deutsch | ${englishVerbFields.map(([, label]) => label).join(' | ')}

Trenne die Felder mit je einem senkrechten Strich. Schreibe den Infinitiv ohne «to». Im letzten Feld steht die gemeinsame Form für he, she und it ohne Pronomen, etwa «studies». Die App ergänzt die Pronomen und das Present Perfect. Verwende die Schreibweise aus der Vorlage. Gibt es eine Form nicht, setze in dieses Feld einen Strich, etwa «können | can | could | – | – | can». Lass Einträge weg, wenn du die Formen nicht sicher bestimmen kannst.

Gib ausschliesslich die fertigen Zeilen aus, ohne Überschriften, Nummerierung, Erklärungen oder Markdown. Diese Beispiele zeigen nur das Format. Übernimm sie nur, wenn die Verben auch in meiner Vorlage vorkommen.

${englishVerbExample}
lernen | study | studied | studied | studying | studies
anhalten | stop | stopped | stopped | stopping | stops
beobachten | watch | watched | watched | watching | watches
aufstehen | get up | got up | got up | getting up | gets up
sein | be | was / were | been | being | is`;

export const learningGoalImportExample = 'Erkläre den Wasserkreislauf. = • Wasser verdunstet von Seen, Flüssen und Meeren. • Wasserdampf kondensiert und bildet Wolken. • Niederschlag gelangt in Gewässer oder versickert im Boden.';

export const learningGoalPrompt = `Erstelle aus meinen hochgeladenen Unterlagen Lernkarten für Lernkarten Maker. Verwende die Lernziele aus der Vorlage. Wenn keine Lernziele genannt sind, formuliere passende Lernziele aus den wichtigsten Inhalten. Prüfe, dass sich jede Antwort mit der Vorlage belegen lässt. Ergänze keine erfundenen Informationen und lass ein Lernziel aus, wenn die Unterlagen keine Antwort darauf geben.

Schreibe genau eine Lernkarte pro Zeile. Links steht das Lernziel in der Sprache der Unterlagen. Formuliere es so, dass es auch ohne die Vorlage verständlich ist, zum Beispiel «Erkläre …» oder «Nenne …». Rechts stehen die wichtigsten Antworten in kurzen Stichpunkten. Verwende im Lernziel kein Gleichheitszeichen. Das erste «=» trennt Lernziel und Antwort. Beginne jeden Stichpunkt mit dem Zeichen «•» und halte sämtliche Stichpunkte derselben Karte in derselben Zeile.

Verwende keine zusätzliche Überschrift, Nummerierung, Fusszeile oder Markdown-Codeblöcke. Gib nur die fertigen Importzeilen aus. Dieses Beispiel zeigt den Aufbau. Nutze für die Ausgabe meine Unterlagen.

${learningGoalImportExample}`;
