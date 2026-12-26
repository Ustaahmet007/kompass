# Die Bilder des Cafés

Die Bilder in `src/cafe` sind selbst gebaut: `scene.py` baut den Raum in Blender und rechnet das Licht, `paint.py` macht daraus ein Gemälde, `export.py` legt alles nach `src/cafe`. Pfade ganz angeben, sonst kann Blender nicht speichern.

    uv venv -p 3.13 env && uv pip install -p env/bin/python bpy==5.2.6 opencv-python-headless pillow
    env/bin/python scene.py tag /tmp/cafe/f-tag.png 1800 72      # auch abend, nacht
    env/bin/python paint.py /tmp/cafe/f-tag.png /tmp/cafe/g-tag.png 7
    # beim Abendrot zusätzlich, wo die Sonne steht: paint.py … 7 0.3428,0.1081,0.0197
    env/bin/python scene.py cup0 /tmp/cafe/fc0.png 900 96        # bis cup3
    env/bin/python paint.py /tmp/cafe/fc0.png /tmp/cafe/gc0.png 3.4
    env/bin/python export.py /tmp/cafe ../src/cafe
