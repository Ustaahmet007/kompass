# Brain für Obsidian

Ein Plugin, das Obsidian am iPad zur Zentrale macht: ein gemaltes Café als Startseite, mit eigenen Räumen für Tag, Aufgaben, Lernen und Lesen, 3D-Universum in sieben Formen (Universum, Gehirn, Stadt, Baum, Blumenwiese, Lichterkette, Sternbilder), Mitschreiben mit dem Apple Pencil, Recherche in Notizen und PDFs, Aufgaben, Lernkarten und Fokus-Timer.

## Am iPad installieren

Ein Computer ist nicht nötig. In Klammern stehen die englischen Namen.

1. **Obsidian** aus dem App Store laden und irgendeinen Vault anlegen. Damit entsteht in der App „Dateien" der Ordner Obsidian.
2. `Brain.zip` in „Dateien" sichern und antippen. Daneben entsteht der Ordner „Brain". Das ist ein fertiger Vault, in dem das Plugin schon steckt.
3. Den Ordner „Brain" in den Ordner Obsidian bewegen: „Auf meinem iPad" → Obsidian, oder iCloud Drive → Obsidian. Er gehört neben den anderen Vault, nicht hinein.
4. In Obsidian das Menü links öffnen, unten auf den Namen des Vaults tippen → **Vaults verwalten** (Manage vaults) → **Brain**.
5. **Dem Ersteller vertrauen und Erweiterungen aktivieren** (Trust author and enable plugins). Fragt Obsidian nicht danach, ist beim Entpacken der unsichtbare Ordner mit dem Plugin verloren gegangen.
6. Die Zentrale öffnet sich. Dort auf **Fächer anlegen** tippen.

**Updates** kommen als eine Datei `Brain-Update-….json`: Einstellungen → Brain → **Update einspielen**. Notizen und Einstellungen bleiben, und wenn die neue Version nicht startet, kommt die alte zurück. `Brain.zip` ist nur für das erste Mal: Ein zweiter Ordner „Brain" könnte den ersten samt Notizen ersetzen.

Beide Dateien erstellt `npm run pack` im Ordner `dist`.

### In einen Vault, den es schon gibt

Das geht über BRAT, sobald es auf GitHub ein Release gibt:

1. Einstellungen → **Externe Erweiterungen** (Community plugins) → zulassen → **Durchsuchen** (Browse) → **BRAT** suchen, installieren und aktivieren.
2. Einstellungen → BRAT → **Beta-Plugin hinzufügen** (Add beta plugin):
   - Repository: `ustaahmet007/kompass`
   - Version: **Neueste Version** (Latest version)
   - Häkchen bei „Plugin nach der Installation aktivieren", dann **Plugin hinzufügen** (Add plugin)

Damit Updates von selbst kommen: in den BRAT-Einstellungen „Beta-Plugins beim Start automatisch aktualisieren" einschalten.

Tipp: Das Menü links lässt sich mit der Stecknadel unten fixieren. Dann bleibt es neben der Seite stehen.

## Alte Mitschriften holen

So kommen zum Beispiel alle Hefte aus Goodnotes in den Vault, egal wie viele MB es sind:

1. In Goodnotes die Ordner auswählen → **Exportieren** → **PDF** → in „Dateien" sichern. Heraus kommt eine ZIP, in der die Ordner erhalten bleiben. Nicht das Backup nehmen: Seine `.goodnotes`-Dateien kann nur Goodnotes öffnen.
2. In der App „Dateien" auf die ZIP tippen. Daneben entsteht ein Ordner.
3. Diesen Ordner öffnen, die Fächer darin auswählen und in den Vault bewegen: iCloud Drive oder „Auf meinem iPad" → Obsidian → Name des Vaults. Gibt es ein Fach dort schon, nur die PDFs hineinbewegen, damit nichts ersetzt wird.

**Hefte durcheinander?** Claude sortiert sie in der Claude-App, ohne API-Schlüssel und ohne Extrakosten. Dafür den ganzen Ordner in den Vault bewegen, dann im Menü links **Hefte sortieren** → **Kopieren**, die Liste in der Claude-App einfügen und die Antwort zurück ins Brain kopieren. Vor dem Verschieben siehst du, was wohin kommt. Es wird nie eine Datei ersetzt, und das letzte Sortieren lässt sich rückgängig machen. Übrig gebliebene leere Ordner kannst du löschen.

Jedes Heft ist dann ein Stern, und jeder Ordner, der direkt im Vault liegt, bekommt seine eigene Farbe. Zum Weiterschreiben das Heft öffnen und oben auf **Darauf schreiben** tippen.

Die erste Suche liest alle PDFs einmal durch, das kann bei vielen Heften etwas dauern. Deine Handschrift findet sie mit, ganz ohne Claude: Goodnotes legt den erkannten Text unsichtbar in die PDF. Auch falsch erkannte Buchstaben stören meistens nicht, und die Treffer öffnen gleich die richtige Seite. Skizzen und Formeln findet die Suche kaum, und PDFs ohne erkannten Text nur über den Namen. Claude kann sich alle Seiten ansehen.

## Claude (optional)

Claude in Brain ist aus und taucht erst auf, wenn ein Schlüssel eingetragen ist. Lernkarten und Hefte sortieren gehen auch ohne, über die Claude-App.

Auf platform.claude.com einen API-Schlüssel erstellen und unter Einstellungen → Brain eintragen. Er bleibt auf diesem Gerät und landet nicht im Vault.

- Abgerechnet wird nach Verbrauch, getrennt vom Claude-Abo. Das Monatslimit steht am Anfang auf 5 $. Der angezeigte Verbrauch ist geschätzt, die genaue Rechnung steht auf platform.claude.com.
- Claude bekommt deine Frage, das Gespräch, die Namen der Ordner und die Notizen, die es zum Antworten nachschlägt.
- Claude kann Notizen und Aufgaben anlegen und ergänzen, aber nichts löschen oder überschreiben.
- Handgeschriebene PDFs schaut sich Claude als Bilder an, höchstens 30 Seiten pro Frage. Mit Opus kostet das ungefähr einen Cent pro Seite.
- Voreingestellt ist Opus. Anthropic bewahrt Anfragen daran 30 Tage auf. Sonnet kostet die Hälfte, Haiku noch viel weniger.

## Licht

Brain richtet sich nach Sonnenauf- und -untergang, den Ort nimmt es aus der Zeitzone des iPads. Das Café geht langsam mit: am Tag Sonne auf dem Tisch, abends ein orange-violetter Himmel über dem See, danach Mond und Lampenlicht.

- **Lampe oben rechts:** Mit der Sonne, Wie das iPad, Immer Tag, Immer Abendrot oder Immer Nacht.
- Unter Einstellungen → Brain lässt sich abschalten, dass auch der Rest von Obsidian diese Farben bekommt.

Die Schriften Averia Serif Libre und Alegreya Sans liegen bei (SIL Open Font License, siehe `src/fonts`).

## Mein Tag: Routine, Woche, Jahr

- **Heute:** Gruppen wie „Morgen" bestehen aus einzelnen Schritten zum Abhaken. Dazu kommen Wasser und das, was heute dran ist. Unter **Anpassen** änderst du alles.
- **Stufen:** Es fängt klein an. Nach 7 guten Tagen von 10 fragt Brain, ob mehr dazukommen soll, und nach einer schlechten Woche, ob weniger besser ist. Ein guter Tag heißt 70 %.
- **Aufgabe:** Mit **+ Aufgabe** trägst du etwas ein, in der Woche auch direkt bei einem Tag.
- **Kopf leeren:** ein Gedanke pro Zeile, Brain macht daraus Hausübungen, Tests und Aufgaben.
- **Woche:** Brain verteilt die Freizeit um Schule, Hausübungen und Lernpläne herum und plant bei jeder Änderung neu. Was du selbst verschiebst, bleibt dort. Nach deiner Schlafenszeit (**Anpassen**, am Anfang 22:30) plant es nichts mehr.
- **Dauer:** Hausübungen zählen 25 Minuten, Kleinigkeiten 5. Mit „(40 min)" im Text sagst du es genau.
- **Jahr:** ein Kästchen pro Tag, je kräftiger, desto mehr geschafft.

## Lesen

Bücher sind PDFs im Ordner `Bücher`. Zieh eine Ecke, dann faltet sich die Seite wie Papier, oder tipp auf den Rand. Brain merkt sich die Seite, und wer lange genug liest, hat das Lesen für heute abgehakt. Gedanken zu einer Seite landen in einer Notiz neben dem Buch. Das Papier wird mit der Lampe dunkel, oder du wählst es selbst. Zwei Finger oder ein Doppeltipp in die Mitte vergrößern, dann schiebst du die Seite mit einem Finger. Ein Tipp ganz am Rand blättert auch vergrößert weiter.

## Zentrale: das Café

Du sitzt in einem Café am Fenster, draußen liegt ein See. Auf der Karte steht eine Frage, passend zu Uhrzeit und Stundenplan, und du bestellst in einem Satz, was du brauchst. Dann kommt eine Tasse, und darin ist die Notiz. Passt mehreres, heißt es „Welche Größe?": Je größer die Tasse, desto mehr Seiten, und **frisch** ist das Neueste. Ein Tipp auf den Bildschirm kürzt das Warten ab. Das geht ohne Claude und kostet nichts.

Unten links sind drei runde Knöpfe:

- **Platz:** am Fenster, auf der Terrasse oder oben auf der Galerie.
- **Wetter:** Regen, Schnee, Nebel oder klar. „Zur Jahreszeit" würfelt jeden Tag etwas Passendes. Es ist nicht das echte Wetter, denn Brain arbeitet offline.
- **Klang:** Regen, Kaminfeuer, Tassen und Stimmen, jedes mit eigenem Regler. Am Anfang aus, und nach 25 oder 50 Minuten hört es von selbst auf. Brain erzeugt die Klänge selbst, es braucht kein Internet. Den Klang gibt es auch an der Lampe oben rechts, in jedem Raum.

## Die Räume

| Raum | Was sich darin bewegt |
|---|---|
| **Mein Tag** | Die Pflanze wächst mit dem, was du abhakst, und das Glas füllt sich. Ein Tipp aufs Glas zählt ein Glas Wasser, ein Tipp auf die Bücher führt zum Lesen. |
| **Aufgaben** | Das Dringendste hängt als Zettel an der Pinnwand. Erledigtes wird zerknüllt und fliegt in den Korb. Darunter steht die ganze Liste. |
| **Lernen** | Jeder Test ist ein Stapel Bücher, ein Buch für jeden offenen Schritt im Lernplan. Ein Tipp öffnet den Test. |
| **Lesen** | Ein Kamin mit Sessel. Das Lesezeichen am Buch hängt so weit herunter, wie du gelesen hast. |

| Du schreibst | Es passiert |
|---|---|
| `Physik von gestern`, `letzte Stunde Mathe` | diese Mitschrift geht auf |
| `Heft über Pendel` | die beste Fundstelle, in PDFs gleich auf der richtigen Seite |
| `Physik` | „Welche Größe?": das Neueste aus diesem Fach |
| `HÜ Mathe Nr. 5 bis morgen` | wird eingetragen, mit Fach und Datum |
| `Physik Test` | Lernplan, Unterlagen und Lernkarten für den Test |

## Universum 3D

Unter **Mehr → Universum 3D** ist jede Notiz ein Punkt. Über **Anpassen** wechselst du die Form:

| Form | Was du siehst |
|---|---|
| Universum | die Fächer in Spiralarmen |
| Gehirn | jedes Fach als Hirnregion |
| Stadt | jedes Fach ein Viertel, mehr Seiten geben höhere Türme |
| Baum | jedes Fach ein Ast, der mit jeder Notiz dichter wird |
| Blumenwiese | jedes Fach eine Blume, die mit jeder Notiz größer wird |
| Lichterkette | jedes Fach eine Kette, jede Notiz ein Lämpchen |
| Sternbilder | jedes Fach ein eigenes Sternbild |

## Lernen

**Test** auf der Startseite antippen und zum Beispiel „Physik Test am Freitag" eintippen. Brain fragt, was drankommt: Hefte aus Brain (auch nur bestimmte Seiten), neue Dateien vom iPad oder Themen. Daraus wird ein Lernplan bis zum Test. Lange Schultage, Hausübungen und andere Tests bekommen weniger Lernstoff, Versäumtes rückt am nächsten Tag nach, und der letzte Tag ist zum Wiederholen.

**Lernkarten** macht Claude in der Claude-App: Auftrag kopieren, dort einfügen, Antwort zurückkopieren. Das braucht keinen API-Schlüssel. Mitschriften aus Brain hängst du dort als PDF an. Brain fragt höchstens 20 am Tag ab, die für den nächsten Test zuerst.

## Mitschreiben

**Datei, PDF oder Foto** auf der Startseite fragt zuerst, ob es für die aktuelle Stunde ist, und dann wohin: als eigene Datei oder hinten an ein Heft. Das Original eines PDF-Hefts bleibt unverändert, Brain legt eine Mitschrift darüber an.

**Mitschreiben** fragt nur nach dem Fach und legt die Mitschrift mit Datum in dessen Ordner. Das Fach, das du sonst um diese Zeit hattest, steht oben. Mit einem **Stundenplan** in den Einstellungen (eine Stunde pro Zeile, etwa `Mo 08:00-08:50 Mathe`) fragt es während der Stunde gar nicht mehr. Gibt es heute schon eine, geht es dort weiter. Das **Thema** über der Seite ist freiwillig und wird Teil des Namens.

**Mitschriften** zeigt alles nach Fach und Datum mit Vorschau. Die Suche findet eigene Mitschriften über Fach, Thema und Datum, Goodnotes-Hefte auch über ihren Inhalt.

- Der Stift schreibt, ein Finger scrollt, zwei Finger zoomen. Ohne Stift: oben auf die Hand tippen, dann schreibt der Finger.
- **Radierer:** „Genau" nimmt nur weg, was er berührt, „Ganzer Strich" den ganzen Strich. Drei Größen.
- **Formen:** Linie, Kreis, Rechteck oder Dreieck zeichnen und den Stift am Ende kurz ruhig halten, dann wird daraus eine saubere Form. Ohne abzusetzen lässt sie sich noch größer ziehen.
- **Eigene Stifte:** Tipp auf den gewählten Stift, um Farbe und Stärke zu ändern, oder auf das Plus für einen neuen.
- **Text:** mit dem „T" auf die Seite tippen und schreiben. Ändern geht mit jedem Werkzeug: einfach antippen. Die Suche findet ihn.
- **Alle Seiten:** ansehen, mit Halten und Ziehen umsortieren, kopieren, einfügen, löschen.
- **Lasso:** etwas einkreisen, dann verschieben, am blauen Punkt größer ziehen, kopieren oder löschen. Ein Tipp nimmt einen einzelnen Strich. Kopiertes lässt sich auch in eine andere Mitschrift einfügen.
- **Darauf schreiben** steht oben bei jeder PDF und in den Mitschriften. Die PDF selbst bleibt, wie sie ist.
- Die Liste mit dem Plus trägt eine Hausübung oder einen Test für dieses Fach ein.
- Über das Blatt mit dem Plus kommen Fotos, Kamerabilder und PDFs hinein, auf denen du weiterschreiben kannst.
- Unter den drei Punkten: als PDF teilen, Papier, dunkles Papier, Seite löschen und „In Text umwandeln (Claude)". Erst danach findet die Recherche deine Handschrift.

## So schreibst du Dinge auf

| Was | Wie |
|---|---|
| Aufgabe | `- [ ] Protokoll abgeben 📅 2027-01-12` |
| Test | `- [ ] Physik Test #test 📅 2027-01-14` |
| Projekt | Notiz im Ordner `Projekte` oder mit `#projekt`; mit `status: fertig` verschwindet es |
| Lernkarte | `Was ist die Periodendauer? :: Zeit für eine Schwingung` |
| Verbindung | `[[Name der Notiz]]` |

Aufgaben und Tests kannst du auch im Raum „Aufgaben" eintippen, zum Beispiel „Physik Test am Freitag".

## Sichern

Unter **Mehr → Alles sichern** packt Brain alles in eine ZIP, Mitschriften zusätzlich als PDF. Sie liegt danach im Ordner `Brain-Export`. Leg sie noch woanders ab, zum Beispiel in iCloud Drive.

## Entwickeln

```bash
npm install
npm run build        # erzeugt main.js und styles.css
npm run pack         # dazu Brain.zip und die Update-Datei in dist
npm test             # testet im echten Obsidian, Bilder in test/out
node test/run.cjs stift   # nur ein Teil, die Namen stehen in run.cjs
```

Die Tests laufen unter Linux mit `xvfb` und Playwright. Beim ersten Mal laden sie Obsidian von GitHub und starten es in seiner mobilen Ansicht mit einem leeren Wegwerf-Vault. Claude wird dabei durch einen lokalen Server ersetzt.

Neue Version: `version` in `manifest.json` und `package.json` erhöhen, dann einen Tag mit genau dieser Nummer pushen. GitHub baut daraus das Release, das BRAT lädt.
