"""Extraction de la maquette vers l'application (v19.0.0).
Usage : python qa/studio-extract.py <NutriApp_Studio_v1.8.html>
Produit assets/css/studio/maquette-v1.8.css et assets/fonts/. Les règles sont reprises dans l'ordre des couches
de la maquette, sans réécriture. Transformations, toutes mécaniques et comptées à l'exécution :
  1. @font-face (police embarquée en base64) -> fichiers assets/fonts/, déclarés dans document.css ;
  2. html{scroll-padding-top} -> document.css (un arbre d'ombre n'a pas d'élément html) ;
  3. sélecteur body -> .nbody (enveloppe qui tient lieu de body dans l'arbre d'ombre) ;
  4. retrait des outils de maquette : style Sobre, sélecteur de style #skin, image de démonstration des recettes."""
import base64, re, sys
from pathlib import Path
root = Path(__file__).resolve().parents[1]
mq = Path(sys.argv[1]).read_text(encoding='utf-8')
css = '\n'.join(m.group(1) for m in re.finditer(r'<style[^>]*>(.*?)</style>', mq, flags=re.S))
count = {}
def sub(label, pattern, repl, text, flags=0):
    out, n = re.subn(pattern, repl, text, flags=flags); count[label] = n; return out
lic = re.match(r'\s*/\*(.*?)\*/', css, flags=re.S)
(root / 'assets/fonts').mkdir(parents=True, exist_ok=True)
(root / 'assets/fonts/OFL.txt').write_text(lic.group(1).strip() + '\n', encoding='utf-8')
css = css[lic.end():]
for weight, data in re.findall(r'@font-face\{font-family:M;font-weight:(\d+);src:url\(data:font/ttf;base64,([A-Za-z0-9+/=]+)\)\}', css):
    (root / f'assets/fonts/manrope-{weight}.ttf').write_bytes(base64.b64decode(data))
css = sub('font-face', r'@font-face\{font-family:M;[^}]*\}', '', css)
css = sub('html', r'(?<![\w-])html\{[^}]*\}', '', css)
css = sub('sobre', r'body:not\(\.fun\)[^{]*\{[^}]*\}', '', css)
css = sub('skin', r'#skin[^{}]*\{[^}]*\}', '', css)
css = sub('skin-print', r'@media print\{\}', '', css)
css = sub('image-demo', r'background-image:url\(data:image/webp;base64,[A-Za-z0-9+/=]+\);', '', css)
css = sub('body', r'(?<![\w.#-])body(?=[\s{:.>,\[])', '.nbody', css)
head = "/* NutriApp v19.0.0 — règles de la maquette NutriApp_Studio_v1.8.html, dans l'ordre de ses couches.\n   Fichier produit par qa/studio-extract.py : ne pas le modifier à la main. Police Manrope : assets/fonts/OFL.txt. */\n"
(root / 'assets/css/studio').mkdir(parents=True, exist_ok=True)
(root / 'assets/css/studio/maquette-v1.8.css').write_text(head + css.strip() + '\n', encoding='utf-8')
print(count, 'octets', len(css))
