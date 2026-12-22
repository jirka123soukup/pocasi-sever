# Počasí Sever – web

Webová verze aplikace Počasí Sever: předpověď na 48 hodin, 5 a 8 dní z modelů DWD ICON a ECMWF IFS.
Data poskytuje [Open-Meteo](https://open-meteo.com/) (CC BY 4.0, bezplatné API pro nekomerční použití),
název obce k aktuální poloze [BigDataCloud](https://www.bigdatacloud.com/).

Čisté HTML, CSS a JavaScript bez sestavování a bez API klíčů. Vybraná místa zůstávají jen v prohlížeči.

- Spuštění: `python3 -m http.server 8791` a otevřít http://localhost:8791
- Testy: `npm test`
- Zveřejnění: GitHub Pages z větve `main`, složka `/ (root)`
