# Brain für Obsidian

Ein Plugin, das Obsidian am iPad zur Zentrale macht: Dashboard, 3D-Universum in sechs Formen (Galaxie, Gehirn, Planet, Zeitspirale, Zellen, Umlaufbahnen), Mitschreiben mit dem Apple Pencil, Recherche in Notizen und PDFs, Claude, Aufgaben, Lernkarten und Fokus-Timer.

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

Jedes Heft ist dann ein Stern, und jeder Ordner, der direkt im Vault liegt, bekommt seine eigene Farbe. Zum Weiterschreiben eine neue Mitschrift anlegen und das Heft über das Blatt mit dem Plus einfügen.

Die erste Suche liest alle PDFs einmal durch, das kann bei vielen Heften etwas dauern. Deine Handschrift findet sie mit, ganz ohne Claude: Goodnotes legt den erkannten Text unsichtbar in die PDF. Auch falsch erkannte Buchstaben stören meistens nicht, und die Treffer öffnen gleich die richtige Seite. Skizzen und Formeln findet die Suche kaum, und PDFs ohne erkannten Text nur über den Namen. Claude kann sich alle Seiten ansehen.

## Claude

Auf platform.claude.com einen API-Schlüssel erstellen und unter Einstellungen → Brain eintragen. Er bleibt auf diesem Gerät und landet nicht im Vault.

- Abgerechnet wird nach Verbrauch, getrennt vom Claude-Abo. Das Monatslimit steht am Anfang auf 5 $. Der angezeigte Verbrauch ist geschätzt, die genaue Rechnung steht auf platform.claude.com.
- Claude bekommt deine Frage, das Gespräch, die Namen der Ordner und die Notizen, die es zum Antworten nachschlägt.
- Claude kann Notizen und Aufgaben anlegen und ergänzen, aber nichts löschen oder überschreiben.
- Handgeschriebene PDFs schaut sich Claude als Bilder an, höchstens 30 Seiten pro Frage. Mit Opus kostet das ungefähr einen Cent pro Seite.
- Voreingestellt ist Opus. Anthropic bewahrt Anfragen daran 30 Tage auf. Sonnet kostet die Hälfte, Haiku noch viel weniger.

## Mitschreiben

**Mitschreiben** fragt nur nach dem Fach und legt die Mitschrift mit Datum in dessen Ordner. Das Fach, das du sonst um diese Zeit hattest, steht oben. Mit einem **Stundenplan** in den Einstellungen (eine Stunde pro Zeile, etwa `Mo 08:00-08:50 Mathe`) fragt es während der Stunde gar nicht mehr. Gibt es heute schon eine, geht es dort weiter. Das **Thema** über der Seite ist freiwillig und wird Teil des Namens.

**Mitschriften** zeigt alles nach Fach und Datum mit Vorschau. Die Suche findet eigene Mitschriften über Fach, Thema und Datum, Goodnotes-Hefte auch über ihren Inhalt.

- Der Stift schreibt, ein Finger scrollt, zwei Finger zoomen. Ohne Stift: oben auf die Hand tippen, dann schreibt der Finger.
- Über das Blatt mit dem Plus kommen Fotos, Kamerabilder und PDFs hinein, auf denen du weiterschreiben kannst.
- Unter den drei Punkten: Papier, dunkles Papier, Seite löschen und „In Text umwandeln (Claude)". Erst danach findet die Recherche deine Handschrift.

## So schreibst du Dinge auf

| Was | Wie |
|---|---|
| Aufgabe | `- [ ] Protokoll abgeben 📅 2027-01-12` |
| Test | `- [ ] Physik Test #test 📅 2027-01-14` |
| Projekt | Notiz im Ordner `Projekte` oder mit `#projekt`; mit `status: fertig` verschwindet es |
| Lernkarte | `Was ist die Periodendauer? :: Zeit für eine Schwingung` |
| Verbindung | `[[Name der Notiz]]` |

Aufgaben und Tests kannst du auch im Raum „Aufgaben" eintippen, Lernkarten kann Claude für dich schreiben.

## Entwickeln

```bash
npm install
npm run build        # erzeugt main.js und styles.css
npm run pack         # dazu Brain.zip und die Update-Datei in dist
npm test             # testet im echten Obsidian, Bilder in test/out
node test/run.cjs stift   # nur ein Teil: raeume, paket, sortieren, universum, stift oder claude
```

Die Tests laufen unter Linux mit `xvfb` und Playwright. Beim ersten Mal laden sie Obsidian von GitHub und starten es in seiner mobilen Ansicht mit einem leeren Wegwerf-Vault. Claude wird dabei durch einen lokalen Server ersetzt.

Neue Version: `version` in `manifest.json` und `package.json` erhöhen, dann einen Tag mit genau dieser Nummer pushen. GitHub baut daraus das Release, das BRAT lädt.
