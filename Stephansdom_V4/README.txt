STEPHANSDOM V4 – DRUCKFERTIGES MODELL, MASSSTAB 70 % VON V3
============================================================
Dom: 477 mm hoch (über Sockel), Grundfläche 389 x 187 mm. Sockel: 434 x 231 x 45 mm. Gesamthöhe 522 mm.
Drucker: Dremel 3D40, nutzbar 245 x 145 x 165 mm. PLA 1,75 mm, Düse 0,4 mm. STL in Millimetern, 100 %, bereits in Druckausrichtung auf Z = 0.

*** ZUERST DRUCKEN: Ordner STL/00_ZUERST_TESTEN ***
  00_Testkachel_klein (ca. 25 min) + 01_Wand_Sued + 02_Wand_Sued.  21_Sockel_1_SW ist die echte Kachel (ca. 10 h), erst danach drucken.
  Wände müssen ohne Gewalt in die Tasche und aneinander gleiten. Zu streng/zu locker: CLEAR in generate.py ändern (0,2 mm je Seite), neu erzeugen.

DATEIEN
  STL/              alle Teile            STL/optional/   5-mm-LED-Schiene, Eckstück für Holzsockel, kleine Testkachel
  Gesamtmodell.glb  Zusammenbau mit Farben (nur Vorschau)   DXF/   Bohr-/Frässchablone für Holzsockel
  Stueckliste.csv   Maße, Ausrichtung, Stützen, Volumen, Filament, Verbindungen
  Druckzeiten.csv   Zeit und Gewicht aus PrusaSlicer        PRUEFBERICHT.txt   Prüfergebnisse        renders/   Bilder
  generate.py -> check.py -> render.py / slice.py   (Python: numpy shapely trimesh manifold3d ezdxf scipy networkx, für Bilder vtk pillow)

WAS IST NEU GEGENÜBER V3
  - Jedes Teil ist EIN geschlossener Volumenkörper (V3: bis zu 876 lose Schalen).
  - Mindestmaße nach dem Skalieren: Stäbe Ø 1,2 mm, Dachrippen 0,8 mm, Wände 2,1 mm, Dachplatten 3,2 mm (über den Noppenlöchern 2,0 mm).
  - Kleine Fenster haben nur noch einen Mittelstab, weil drei Stäbe bei 70 % zusammenwachsen würden.
  - Türme durchdringen Wände, Fassade und Dach nicht mehr: diese Teile sind dort ausgeschnitten. Fenster, die in V3 hinter einem Turm lagen, entfallen, ebenso Rose und Lanzette der Westfassade (steckten in V3 im Heidenturm und waren unsichtbar).
  - Kapelle 1 um 10 mm nach Westen verschoben (steckte im Südturm); alle Kapellen stehen vor den Strebepfeilern.
  - Neu: 19_Dachbinder (Auflage am First) und 19_Vierungsbogen (schließt den Höhensprung zwischen den beiden Dächern).
  - Neu: zwei WAPPEN als Relief auf der Nordseite des Chordachs: 08_Dach_4_1 Republik Österreich, 08_Dach_5_1 Stadt Wien.
    Vereinfachte Darstellung; Reihenfolge und Details vor dem Bemalen mit einem Foto vergleichen.
    Farben: Feld cremeweiß, Adler schwarz, Brustschild rot, Kreuz bzw. Balken weiß, Rand goldgelb.
  - Turmspitze: letztes Helmstück massiv, das Gitter wäre dort zugewachsen. Kreuz auf Kugel mit Zapfenloch.

VERBINDUNGEN (Spiel 0,2 mm je Seite)
  Alles am Boden      ganzer Grundriss steckt 3 mm tief in der passenden Tasche im Sockel
  Wand – Wand/Turm    senkrechte Nut und Feder. Statt Querstiften: druckt ohne Stützen und jedes Teil lässt sich von oben einsetzen
  Turmstufen, Helm    Steckring OBEN an der unteren Stufe, 4,5 mm hoch. Nicht unten an der oberen, weil diese sonst Stützen bräuchte
  Heidentürme         vier Ecknocken statt Ring, damit 12 mm Kabelkern frei bleiben
  Dachplatten         je 2 Noppen auf der schrägen Wandauflage, senkrecht abhebbar, NICHT KLEBEN
  Giebel              2 Stifte Ø 3 mm auf der Wand darunter, die beiden Hälften mit Schwalbenschwanz
  Sockel              Schwalbenschwänze; je Deckel 6 Schrauben M2,5 x 10 (selbstschneidend, Vorloch 2,1 mm)

ZUSAMMENBAU
  Steckflächen nicht bemalen, sonst klemmen sie. Zuerst alles trocken stecken.
   1. Sockel 1 SW, dann 2 SO, 3 NW, 4 NO jeweils von oben einschieben. Optional M3 durch die Rippen an den Fugen.
   2. LED-Masten (Südturm 3 Stück, Nordturm 2, Heidentürme je 1) mit Streifen und Kabel einsetzen, Kabel durch die Bohrungen nach unten.
   3. Unterste Turmstufen: 10_Suedturm_1, 13_Nordturm_1, 15_Heidenturm_*_1.
   4. Wände 01–05, Westfassade, Chorabschluss. Dann Kapellen (LED vor dem Dach einlegen).
   5. LED-Schienen in die Wandhaken hängen, Vierungsbogen und Dachbinder einsetzen.
   6. Giebelhälften flach am Tisch zusammenstecken, dann gemeinsam auf die Stifte setzen.
   7. Restliche Turmstufen, Haube, Heidenturmdächer, Helm 1–4, Kreuz.
   8. Dachplatten lose auflegen.  9. Elektronik einbauen, Deckel anschrauben.

ELEKTRONIK (Technikfach 37 mm hoch, Zugang von unten)
  SW-Kachel   NFC-Fenster 44 x 44 mm, 1,0 mm dünn, oben durch eingravierten Rahmen markiert. Ein PN532 (ca. 43 x 41 mm) passt direkt hinein; ein RC522 (60 x 40) liegt 4 mm tiefer.
  NW-Kachel   Lautsprecher Ø 28 mm im Ring hinter dem Lochgitter
  SO-Kachel   ESP32-DevKit (Rahmen 57 x 29,5 mm), 18650-Halter (79 x 23 mm), Rückwand: USB-C 13 x 7 mm, Schalter Ø 6 mm
  NO-Kachel   Platz für DF2301Q (51 x 34 mm) mit Mikrofonlöchern darüber
  MODULE VOR DEM DRUCK NACHMESSEN: Die Rahmenmaße sind übliche Werte, eure Platinen wurden nicht vermessen. Ändern: frame4(...) in generate.py.
  Rahmen halten nur seitlich, Platinen mit Klebeband oder Heißkleber sichern. Für die USB-C-Buchse gibt es keine eigene Halterung.
  Kabel       Ø 6 mm unter jedem Turm, jeder Kapelle und viermal im Langhaus. Türme innen bis zum Helm offen.
  LED         10-mm-Streifen auf Schienen und Masten, nie direkt auf die dünnen Wände. Heidenturm-Mast ist 8 mm breit: 5-mm-Streifen.
  18650-Zellen nur mit Schutz- und Ladeschaltung. Netzteil nach tatsächlicher LED-Anzahl auslegen.

DRUCK
  0,2 mm Schicht, 2 Außenlinien, 15 % Füllung. Stützen nur bei 11_Suedturm_Helm_1 bis _3 (nur ab Druckbett).
  Brim 5 mm bei Wänden, Heidentürmen, Kapellen, Masten, Schienen und Helm; vor dem Einstecken sauber abschneiden, sonst passt der Fuß nicht in die Tasche.
  Der Slicer warnt bei den Sockelkacheln vor Brücken: das sind die 3 mm tiefen Taschen. Der Slicer meldet auch die Fensterstäbe als dünn und zerbrechlich. Durchhang der Taschen mit der kleinen Testkachel prüfen.
  PrusaSlicer-Schätzung mit vorsichtigem Dremel-Profil: ca. 202 h und 1,78 kg PLA für 80 Druckteile. Davon Sockel + Deckel 64 h / 740 g, Dom + LED-Halter 138 h / 1035 g.
  Kleine Teile zu zweit oder dritt drucken: Viel Zeit ist Kühlpause pro Schicht (mind. 12 s).

HOLZ STATT KUNSTSTOFF
  DXF/Holzsockel_Schablone.dxf: Umriss, 3 mm tiefe Taschen, Ø 6 mm Bohrungen, NFC-Ausschnitt (dort dünnes Plastik einsetzen), Lautsprecherlöcher.
  Dazu 4x 23_Eckstueck_Holzsockel. Das spart den größten Brocken an Druckzeit (siehe oben).

FARBE
  Grundierung, dann Acryl: Sandsteinbeige, Cremeweiß, Dunkelgrün, Goldgelb, Anthrazit, Patinagrün, Gold. Die STL enthalten keine Farbe.

GRENZEN
  Alles ist am Rechner geprüft, noch nichts gedruckt. Passung, Brücken und die Ø 1,2 mm Stäbe zeigt erst der Testdruck.
