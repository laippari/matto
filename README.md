# Matto – räsymattojen suunnittelutyökalu

Henkilökohtainen työkalu räsymattojen suunnitteluun. Tämä vaihe sisältää
**kudekirjaston**: tuontiskriptit, jotka keräävät verkkokaupoista kuteiden ja
loimien tuotetiedot ja kuvat ja laskevat jokaisesta kuvasta kuteen
värijakauman simulaattoria varten.

## Käyttö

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
3. **Pakkauksen värit poistetaan**: väri, joka toistuu saman tuoteperheen
   useimmissa värivaihtoehdoissa (esim. rullan paperietiketti), on pakkauksen
   eikä kuteen väri. Saman kaupan muista perheistä löytyneet pakkausvärit
   poistetaan myös pienemmistä perheistä. Yli 45 %:n osuutta ei poisteta,
   koska se on todennäköisesti kuteen oma väri.

Tunnettu rajoitus: vaaleissa ja beigeissä kuteissa etiketti ja kude ovat
lähes samaa sävyä, jolloin osa etiketin väristä jää palettiin. Lisäksi
kauppojen kuvat voivat olla muokattuja (Satoorilla on tekoälyllä siistittyjä
tuotekuvia, mistä kirjastossa on huomio). Korjaa tarvittaessa käsin.

## Käsin korjaaminen ja omat kuteet

- `data/korjaukset.json`: kuteen id → kentät, jotka korvaavat tuodut arvot
  (esim. `paletti`). Säilyy uusissa tuonneissa.
- `data/omat_kuteet.json`: omat kuteet (esim. kotona leikatut kangaskuteet).
  Kuva voi olla paikallinen tiedosto, josta paletti lasketaan, tai paletin voi
  antaa suoraan. Mallina `data/omat_kuteet.esimerkki.json`.
