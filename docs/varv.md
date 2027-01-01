# Varvsmodulen

För firmor med egna bryggor, hallar eller uppställningsplats. Den bygger på planen i
Varvsorder (`Appar/Varvsorder/PLAN.md`) men ligger i Bojen, med samma kunder, båtar, jobb och
fakturaunderlag som resten av systemet.

## Påslagning

Modulen är av tills ägaren eller en administratör trycker *Slå på varvsmodulen* under
`/varv`. Inställningen ligger i `tenant.settings.yard` (`enabled`, `stepMinutes`). Så länge den
är av syns inte *Varvet* och *Arbetspass* i menyn.

## Platskartan (`/varv`)

- **Bryggor** har fasta rader som gäller år efter år (`yard_row.season` är tom).
- **Hallar och uppställningsplats** får nya rader varje säsong (`2026/27` från juli). *Kopiera
  förra säsongens rader* tar fjolårets packning som utgångspunkt.
- **Plats 1 står närmast utgången.** Alla båtar med lägre nummer i samma rad står i vägen, och
  kartan visar hur många. Samma ordning är vårens hämtningsordning.
- **Varje flytt sparas som en egen rad** (`yard_placement`), med databasens klocka. Båtens plats
  nu är den senaste raden, och ingen flytt skrivs över.
- **Klar för hämtning** är ingen plats: den visas när alla båtens pågående jobb är klara.

## Arbetspass (`/varv/pass`)

Ett tryck startar ett pass på ett bokat jobb, och man kan ha ett pass igång i taget. Passet
avslutas med texten om vad som gjordes och delarna, en per rad: `artikelnummer; benämning;
antal`. Ett pass utan text går inte att avsluta. Det gäller både i koden och i databasen
(`work_session_closed_has_text`).

## Arbetsorder och fakturaunderlag (`/varv/order/{jobb}`)

Arbetsordern visar passen som en ström, med det senaste först. Ägaren och administratörer ser
också ett förslag till fakturaunderlag:

- **tid** från passen gånger timpriset, avrundad uppåt till firmans steg (15 minuter om inget
  annat är valt);
- **delar** med försäljningspris från delregistret, och en del som saknas där läggs till;
- **förvaring** efter båtens längd och bredd, om jobbets tjänst är prissatt per m². Den tas med en
  gång (`job_line.is_storage`).

Inget blir en faktura förrän någon godkänner förslaget. Då hamnar raderna på jobbet, passen
markeras som fakturerade och allt går vidare samma väg som annat fakturaunderlag.

## Inte byggt än

- stämpelklocka med RFID och närvaro (Varvsorders fas 2);
- bilder på arbetspasset och chatt per arbetsorder;
- kundlänk med status och bilder;
- offline i hallarna: sidorna är vanliga formulär som tål dålig täckning, men de sparar inget
  utan nät.
