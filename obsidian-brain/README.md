# Brain für Obsidian

Ein Plugin, das Obsidian am iPad zur Zentrale macht: Dashboard, 3D-Universum in sechs Formen (Galaxie, Gehirn, Planet, Zeitspirale, Zellen, Umlaufbahnen), Mitschreiben mit dem Apple Pencil, Recherche in Notizen und PDFs, Claude, Aufgaben, Lernkarten und Fokus-Timer.

## Am iPad installieren

Ein Computer ist nicht nötig. In Klammern stehen die englischen Namen.

1. **Obsidian** aus dem App Store laden oder aktualisieren und einen Vault anlegen. In iCloud ist er gleich gesichert.
2. Einstellungen → **Externe Erweiterungen** (Community plugins) → zulassen → **Durchsuchen** (Browse) → **BRAT** suchen, installieren und aktivieren.
3. Einstellungen → BRAT → **Beta-Plugin hinzufügen** (Add beta plugin):
   - Repository: `ustaahmet007/kompass`
   - Version: **Neueste Version** (Latest version)
   - Häkchen bei „Plugin nach der Installation aktivieren", dann **Plugin hinzufügen** (Add plugin)
4. Die Zentrale öffnet sich. Dort auf **Fächer anlegen** tippen.

Damit Updates von selbst kommen: in den BRAT-Einstellungen „Beta-Plugins beim Start automatisch aktualisieren" einschalten.

Tipp: Das Menü links lässt sich mit der Stecknadel unten fixieren. Dann bleibt es neben der Seite stehen.

## Claude

Auf platform.claude.com einen API-Schlüssel erstellen und unter Einstellungen → Brain eintragen. Er bleibt auf diesem Gerät und landet nicht im Vault.

- Abgerechnet wird nach Verbrauch, getrennt vom Claude-Abo. Das Monatslimit steht am Anfang auf 5 $. Der angezeigte Verbrauch ist geschätzt, die genaue Rechnung steht auf platform.claude.com.
- Claude bekommt deine Frage, das Gespräch, die Namen der Ordner und die Notizen, die es zum Antworten nachschlägt.
- Claude kann Notizen und Aufgaben anlegen und ergänzen, aber nichts löschen oder überschreiben.
- Voreingestellt ist Opus. Anthropic bewahrt Anfragen daran 30 Tage auf. Sonnet kostet die Hälfte, Haiku noch viel weniger.

## Mitschreiben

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
npm test             # testet im echten Obsidian, Bilder in test/out
node test/run.cjs stift   # nur ein Teil: raeume, universum, stift oder claude
```

Die Tests laufen unter Linux mit `xvfb` und Playwright. Beim ersten Mal laden sie Obsidian von GitHub und starten es in seiner mobilen Ansicht mit einem leeren Wegwerf-Vault. Claude wird dabei durch einen lokalen Server ersetzt.

Neue Version: `version` in `manifest.json` und `package.json` erhöhen, dann einen Tag mit genau dieser Nummer pushen. GitHub baut daraus das Release, das BRAT lädt.
