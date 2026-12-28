# Where the Field Guide theme's art comes from

Every mushroom is lifted from a scan of a real old book. The paper was removed
and each group was made to stand on the same ground line. The uncolored version
(`-line`) was made from the same scan by `tools/pieces.py` in the theme's work
folder. Nothing was redrawn. In 22 groups white flesh was as light as the paper and had dropped out of the cutout; it was put back from the
same scans in 1.3.1, and white parts that touch the paper got a faint shaded edge so they show on a pale page.

M. C. Cooke draws his mushrooms one by one on a colored ground. For the five
kinds taken from him, `tools/groups.py` stands them together as a group, some of
them mirrored, in grass from Michael 2, scan 77, or on a stump from Michael 3,
scan 129.

| Short name | Book | License |
| --- | --- | --- |
| Michael 1, 2, 3 | Edmund Michael, *Führer für Pilzfreunde*, 1901 to 1905 ([volume 1](https://www.biodiversitylibrary.org/item/21950), [volume 2](https://www.biodiversitylibrary.org/item/21955), [volume 3](https://www.biodiversitylibrary.org/item/21946)) | Out of copyright, as listed by the Biodiversity Heritage Library (NOT_IN_COPYRIGHT) |
| Gramberg | E. Gramberg, *Pilze der Heimat*, 1913 ([scan](https://www.biodiversitylibrary.org/item/22670)) | Out of copyright, same listing |
| Cooke 3, 4, 5, 8 | M. C. Cooke, *Illustrations of British Fungi*, 1881 to 1891 ([volume 3](https://www.biodiversitylibrary.org/item/75305), [volume 4](https://www.biodiversitylibrary.org/item/75306), [volume 5](https://www.biodiversitylibrary.org/item/75307), [volume 8](https://www.biodiversitylibrary.org/item/75310)) | Out of copyright, same listing |

| Other files | Source | License |
| --- | --- | --- |
| `row.webp` | Nine of the mushrooms from Michael 1 and 2 | As above |
| `engraving.webp` | Gramberg | As above |
| `ferns-left.webp`, `ferns-right.webp` | Five fronds from Thomas Moore, *The ferns of Great Britain and Ireland*, nature-printed by Henry Bradbury, 1855 ([scans 70, 102, 192 and 202](https://www.biodiversitylibrary.org/item/9497)). Cut out, dried in color and arranged by `tools/ferns.py` in the theme's work folder | Public domain, as listed by the library |
| `facts.json` | Written for this theme. Sources in `FACTS.md` | Original text |
| `paper.jpg` | Paper texture, made by code | Original, yours to use |
| `old-standard.woff2`, `old-standard-italic.woff2` | Old Standard TT by Alexey Kryukov | SIL Open Font License 1.1, in `LICENSE-OldStandard.txt` |
| `alarm.mp3` | See `../SOUNDS.md` | See there |

Copyright was checked on December 25, 2026.

## The rare finds

| File | What it shows | Made from |
| --- | --- | --- |
| `foxfire.webp` | Bitter oyster, *Panellus stipticus* | Michael 3, scan 85. Recolored to look like it does at night: the light and dark are the plate's, the colors are ours |
| `fairy-ring.webp` | Fairy ring champignon, *Marasmius oreades* | Three mushrooms from Cooke 7, plate 1118, scan 321 ([volume 7](https://www.biodiversitylibrary.org/item/75309), out of copyright, same listing), repeated in a ring on grass from Michael 2, scan 77 |

Both are put together by `tools/rare.py` in the theme's work folder. Checked on December 26, 2026.

## The 51 mushrooms

The names are today's, matched to the names printed in the books. They are here
for decoration only. **Do not use this theme to decide what is safe to eat.**

| File | Name | Latin name | Where it was found |
| --- | --- | --- | --- |
| `amethyst-deceiver` | Amethyst deceiver | *Laccaria amethystina* | Gramberg, scan 79 |
| `aniseed-funnel` | Aniseed funnel | *Clitocybe odora* | Michael 2, scan 133 |
| `banded-mottlegill` | Banded mottlegill | *Panaeolus cinctulus* | Cooke 5, plate 631, scan 45 |
| `earthstar` | Barometer earthstar | *Astraeus hygrometricus* | Michael 3, scan 175 |
| `black-morel` | Black morel | *Morchella elata* | Michael 2, scan 23 |
| `blackening-waxcap` | Blackening waxcap | *Hygrocybe conica* | Michael 2, scan 75 |
| `bloodstained-fibrecap` | Bloodstained fibrecap | *Inocybe haemacta* | Cooke 3, plate 390, scan 483 |
| `bloody-brittlegill` | Bloody brittlegill | *Russula sanguinaria* | Michael 3, scan 99 |
| `brick-cap` | Brick cap | *Hypholoma lateritium* | Michael 2, scan 103 |
| `butter-waxcap` | Butter waxcap | *Hygrocybe ceracea* | Michael 1, scan 105 |
| `candlesnuff` | Candlesnuff fungus | *Xylaria hypoxylon* | Michael 3, scan 31 |
| `chanterelle` | Chanterelle | *Cantharellus cibarius* | Michael 1, scan 95 |
| `common-inkcap` | Common inkcap | *Coprinopsis atramentaria* | Gramberg, scan 31 |
| `crimson-waxcap` | Crimson waxcap | *Hygrocybe punicea* | Michael 1, scan 105 |
| `death-cap` | Death cap | *Amanita phalloides* | Gramberg, scan 147 |
| `satans-bolete` | Devil’s bolete | *Rubroboletus satanas* | Michael 1, scan 73 |
| `blewit` | Field blewit | *Lepista personata* | Michael 2, scan 137 |
| `fly-agaric` | Fly agaric | *Amanita muscaria* | Michael 1, scan 145 |
| `lilac-webcap` | Gassy webcap | *Cortinarius traganus* | Michael 1, scan 137 |
| `golden-chanterelle` | Golden chanterelle | *Craterellus lutescens* | Michael 2, scan 43 |
| `greencracked-brittlegill` | Greencracked brittlegill | *Russula virescens* | Gramberg, scan 63 |
| `grey-coral` | Grey coral | *Clavulina cinerea* | Michael 3, scan 45 |
| `horn-of-plenty` | Horn of plenty | *Craterellus cornucopioides* | Michael 1, scan 89 |
| `cep` | King bolete | *Boletus edulis* | Michael 1, scan 51 |
| `lacquered-bracket` | Lacquered bracket | *Ganoderma lucidum* | Michael 3, scan 55 |
| `larch-bolete` | Larch bolete | *Suillus grevillei* | Michael 1, scan 61 |
| `liberty-cap` | Liberty cap | *Psilocybe semilanceata* | Cooke 4, plate 572, scan 597 |
| `meadow-coral` | Meadow coral | *Clavulinopsis corniculata* | Michael 3, scan 43 |
| `orange-bolete` | Orange bolete | *Leccinum aurantiacum* | Michael 1, scan 57 |
| `oyster` | Oyster mushroom | *Pleurotus ostreatus* | Gramberg, scan 83 |
| `parasol` | Parasol | *Macrolepiota procera* | Michael 1, scan 141 |
| `parrot-waxcap` | Parrot waxcap | *Gliophorus psittacinus* | Michael 3, scan 85 |
| `pigs-ear` | Pig’s ear | *Gomphus clavatus* | Michael 2, scan 41 |
| `plums-and-custard` | Plums and custard | *Tricholomopsis rutilans* | Michael 1, scan 143 |
| `purple-rustgill` | Purple rustgill | *Gymnopilus purpuratus* | Cooke 8, plate 964, scan 283 |
| `red-cage` | Red cage | *Clathrus ruber* | Michael 3, scan 171 |
| `red-cracking-bolete` | Red-cracking bolete | *Xerocomellus chrysenteron* | Michael 1, scan 69 |
| `rosy-bonnet` | Rosy bonnet | *Mycena rosea* | Gramberg, scan 87 |
| `saffron-milkcap` | Saffron milkcap | *Lactarius deliciosus* | Michael 1, scan 111 |
| `salmon-salad` | Salmon salad | *Guepinia helvelloides* | Michael 3, scan 35 |
| `shaggy-inkcap` | Shaggy inkcap | *Coprinus comatus* | Gramberg, scan 29 |
| `shaggy-scalycap` | Shaggy scalycap | *Pholiota squarrosa* | Michael 2, scan 119 |
| `scaly-hedgehog` | Shingled hedgehog | *Sarcodon imbricatus* | Michael 1, scan 87 |
| `sickener` | The sickener | *Russula emetica* | Michael 1, scan 121 |
| `sulphur-tuft` | Sulphur tuft | *Hypholoma fasciculare* | Michael 1, scan 127 |
| `velvet-shank` | Velvet shank | *Flammulina velutipes* | Michael 2, scan 127 |
| `verdigris` | Verdigris roundhead | *Stropharia aeruginosa* | Michael 2, scan 105 |
| `willow-shield` | Willow shield | *Pluteus salicinus* | Cooke 8, plate 1169, scan 243 |
| `woolly-milkcap` | Woolly milkcap | *Lactarius torminosus* | Michael 1, scan 113 |
| `gypsy` | Wrinkled cortinarius | *Cortinarius caperatus* | Michael 1, scan 133 |
| `yellow-fan` | Yellow fan | *Spathularia flavida* | Michael 3, scan 19 |

"Bloodstained fibrecap" and "Purple rustgill" are plain translations of the Latin
names. We found no settled English name for either.

## The psilocybin mushrooms

Five kinds belong to this group. Each was checked against published lab work.

| Name | Printed in Cooke as | Where psilocybin was reported |
| --- | --- | --- |
| Liberty cap | *Agaricus (Psilocybe) semi-lanceatus* | [Stijve and Kuyper 1985](https://www.thieme-connect.com/products/ejournals/abstract/10.1055/s-2007-969526) |
| Banded mottlegill | *Agaricus (Panaeolus) subbalteatus* | [Stijve and Kuyper 1985](https://www.thieme-connect.com/products/ejournals/abstract/10.1055/s-2007-969526) |
| Willow shield | *Agaricus (Pluteus) salicinus* | [Study of Norwegian species](https://pubmed.ncbi.nlm.nih.gov/17340325/) |
| Bloodstained fibrecap | *Agaricus (Inocybe) haemactus* | [Stijve, Klán and Kuyper 1985](https://repository.naturalis.nl/pub/532375/) |
| Purple rustgill | *Agaricus (Flammula) purpuratus* | [Gartz 1989](https://repository.naturalis.nl/pub/532047) |

Left out on purpose: the spectacular rustgill (*Gymnopilus junonius*). It is often
listed with this group, but [it has no psilocybin](https://en.wikipedia.org/wiki/Gymnopilus_junonius).
