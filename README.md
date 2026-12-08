# Matto – räsymattojen suunnittelutyökalu

Henkilökohtainen työkalu räsymattojen suunnitteluun. Kaksi osaa:

- **Sovellus** (`sovellus/`): mobiiliselaimessa toimiva suunnittelunäkymä.
  Valitse kuteet, maton koko ja raidoitus ja katso mattoa kolmiulotteisena.
- **Kudekirjasto** (`tuonti/`, `data/`): tuontiskriptit, jotka keräävät
  verkkokaupoista kuteiden ja loimien tuotetiedot ja kuvat ja laskevat
  jokaisesta kuvasta kuteen värijakauman.

## Sovellus

```sh
cd sovellus
npm install
npm run dev      # kehityspalvelin, http://localhost:5173
npm run build    # tuotantokäännös kansioon dist/
npm run yksi     # lisäksi dist/yksi/index.html: koko sovellus yhtenä tiedostona
```

Näkymässä on matto lattialla ja kolme asiaa, joita voi muuttaa:

- **Kuteet**: plussasta aukeaa hylly, jossa kauppojen kuteet ovat kerinä
  lajeittain ja värin mukaan järjestettyinä. Mattoon voi valita enintään kuusi.
  Valittua kerää napauttamalla näkee tuotteen, kaupan ja hinnan.
- **Raidoitus**: sovellus ehdottaa valituista kuteista kymmentä raidoitusta.
  Noppa arpoo uudet.
- **Koko**: mittaluvuista aukeaa mittanauha leveydelle (40–200 cm) ja
  pituudelle (50–600 cm). Loimen värin voi vaihtaa telakan vasemmasta reunasta.

Mattoa voi kiertää, siirtää ja lähentää sormilla, hiirellä tai näppäimistöllä.
Suunnitelma tallentuu selaimeen.

### Rakenne

| Kansio | Sisältö |
|---|---|
| `src/malli/` | raidoitus (`raidoitus.ts`) ja kudonta riveiksi (`kudonta.ts`); ei riipu käyttöliittymästä |
| `src/nakyma/` | 3D-näkymä: varjostimet, kamera ja näyttämö (three.js) |
| `src/ui/` | käyttöliittymän osat (React) |
| `src/tila.ts` | sovelluksen tila ja tallennus |
| `scripts/vie-kuteet.mjs` | kudekirjasto → `src/data/kuteet.json` (ajetaan automaattisesti) |
| `scripts/keramuoto.py` | lankakerän muoto → `src/ui/keramuoto.json` |
| `scripts/yksi-tiedosto.mjs` | käännös yhdeksi HTML-tiedostoksi |

Matto piirretään kokonaan varjostimessa kahdesta pienestä taulukosta (kuteen
väri sarakkeittain ja riveittäin sekä rivien korkeudet), joten sitä voi katsoa
loimilankojen tarkkuudella ilman suuria tekstuureja. Kauppojen tuotekuvia ei
käytetä sovelluksessa: kuteen väri ja kirjavuus lasketaan kuvan paletista.

Vienti (`npm run kuteet`) jättää pois monikudepakkaukset, loimet,
kanttinauhat ja poistuneet tuotteet ja yhdistää saman värin eri pakkauskoot
yhdeksi keräksi. Uusi tuoteperhe tulee hyllyyn, kun sille lisätään rivi
vientiskriptin `TUOTTEET`-taulukkoon (laji, kuteen korkeus matossa ja
epätasaisuus).

## Kudekirjaston tuonti

```sh
pip install -r requirements.txt
python -m tuonti                      # kaikki kaupat (Satoor kestää ~10 min)
python -m tuonti --kaupat lankava     # vain valitut kaupat
python -m tuonti --offline            # vain välimuistista, ei verkkohakuja
python -m tuonti --ei-kuvia           # pelkät tuotetiedot
```

Tulos kirjoitetaan tiedostoon `data/kudekirjasto.json`. Jos yhden kaupan
tuonti epäonnistuu, sen edelliset tiedot säilyvät.

Haetut sivut tallennetaan välimuistiin (`.valimuisti/`, oletuksena 7 vrk) ja
kuvat kansioon `data/kuvat/`. Kumpikaan ei ole versionhallinnassa: kuvat ovat
kauppojen omaisuutta ja ladataan uudelleen komennolla `python -m tuonti`.

## Kaupat

| Kauppa | Alusta | Tapa | Sisältö |
|---|---|---|---|
| [Kudekauppa Satoor](https://www.kudekauppa.fi) | Finqu | kategoriasivut + tuotesivujen Open Graph -metatiedot | trikookuteet, loimet |
| [Lankava](https://www.lankava.fi) | Magento | kategoriasivut + tuotesivun `jsonConfig` (värivaihtoehdot kuvineen) | ontelo-, punos- ja trikookuteet, kanttinauhat, matonkudelajitelmat |
| [Taito Shop](https://taitoshop.fi) | WooCommerce | julkinen Store API (JSON) | poppanakude, mattoloimet |

Hakija on kohtelias: pyyntöjen välillä on vähintään sekunnin tauko
palvelinta kohti, eikä robots.txt:n kieltämiä polkuja (Satoorin `/api/`,
Lankavan kyselyparametrit) käytetä.

Selvitetty, mutta ei mukana: Lanka-Tekstiili (sivusto vaatii robottitarkistuksen),
Kempeleen mattokutomo (ei verkkokauppaa, tiedot käsin), mattokutomo.fi
(verkkotunnuksessa on nykyään kasinosivusto).

## Kudekirjaston rakenne

```jsonc
{
  "paivitetty": "2026-12-08T10:00:00+00:00",
  "kaupat": { "lankava": { "nimi": "Lankava", "url": "..." } },
  "tuonti": { "lankava": "ok, 487 tuotetta" },
  "kuteet": [
    {
      "id": "lankava-lankava-lilli-ontelokude-rulla-549",
      "kauppa": "lankava",
      "nimi": "Lilli-ontelokude, 1. Valkoinen",
      "tuote": "Lilli-ontelokude",          // tuoteperhe, jos värivaihtoehto
      "vari": "1. Valkoinen",
      "tyyppi": "ontelokude",                // trikookude, ontelokude, poppanakude, punoskude,
                                             // kude, kanttinauha, lanka, loimi
      "url": "https://www.lankava.fi/fi/lankava-lilli-ontelokude-rulla/",
      "hinta": 15.5, "valuutta": "EUR",
      "myyntiera": "n. 1 kg", "paino_kg": 1.0,
      "materiaali": "...", "saatavilla": true,
      "kategoriat": ["Ontelokuteet"],
      "kuvaus": "...",
      "kuvat": [{ "url": "https://...", "tiedosto": "data/kuvat/....jpg" }],
      "paletti": [{ "hex": "#eeeae3", "osuus": 0.82 }, { "hex": "#d4cfc6", "osuus": 0.18 }],
      "monikude": false,                     // true = pakkauksessa useita erivärisiä kuteita
      "huomiot": ["..."],
      "haettu": "2026-12-08T10:00:00+00:00"
    }
  ]
}
```

## Värianalyysi (`tuonti/varit.py`)

1. Kuva pienennetään, ja tausta tunnistetaan kuvan reunoilta: taustaksi
   tulkitaan vain taustan värinen alue, joka on yhteydessä kuvan reunaan.
2. Jäljelle jääneet pikselit ryhmitellään k-means-menetelmällä
   CIELAB-väriavaruudessa, lähes samat sävyt yhdistetään ja alle 3 %:n
   osuudet pudotetaan pois.
3. **Rullan etiketti ohitetaan**: väri, joka toistuu saman tuoteperheen
   useimmissa värivaihtoehdoissa (esim. rullan paperietiketti), on pakkauksen
   eikä kuteen väri. Sellaisen perheen paletit lasketaan uudelleen pelkästä
   rullan yläosasta, jossa kude näkyy etiketin yläpuolella. Perheet, joiden
   etiketin väri vaihtelee kuvittain, on lueteltu käsin (`ETIKETTIPERHEET`).
   Pienistä perheistä, joista etikettiä ei voi tunnistaa tilastollisesti,
   poistetaan saman kaupan muista perheistä tunnistetut pakkausvärit.

Tunnettu rajoitus: kauppojen kuvat voivat olla muokattuja (Satoorilla on
tekoälyllä siistittyjä tuotekuvia, mistä kirjastossa on huomio), ja kuvan
valaistus vaikuttaa sävyyn. Korjaa tarvittaessa käsin.

## Monikudepakkaukset

Lajitelmat, paalit ja muut pakkaukset, joissa on useita erivärisiä kuteita,
merkitään kentällä `monikude: true` (`on_monikude` tiedostossa
`tuonti/yhteinen.py`: kategoria, nimi tai kuvaus). Ne säilyvät kirjastossa,
mutta sovellus ei tarjoa niitä, koska pakkauksen värejä ei voi valita
yksitellen. Merkinnän voi asettaa myös käsin tiedostossa
`data/korjaukset.json`.

## Käsin korjaaminen ja omat kuteet

- `data/korjaukset.json`: kuteen id → kentät, jotka korvaavat tuodut arvot
  (esim. `paletti`). Säilyy uusissa tuonneissa.
- `data/omat_kuteet.json`: omat kuteet (esim. kotona leikatut kangaskuteet).
  Kuva voi olla paikallinen tiedosto, josta paletti lasketaan, tai paletin voi
  antaa suoraan. Mallina `data/omat_kuteet.esimerkki.json`.
