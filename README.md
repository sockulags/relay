# Relay

Bygg och prova egna agenter för Teams och ServiceNow. Den här första versionen använder regler och svarsmallar. Inga språkmodeller körs. Testpanelen använder bara testdata, även när servern har riktiga anslutningar.

## Testa utan företagskonton

Använd Node.js 24 med npm. Kör från projektmappen.

```sh
npm ci
npm run build
npm run lab
```

Öppna [Relay](http://127.0.0.1:3410) i webbläsaren. I övningsläget är alla externa kopplingar avstängda och varje schemaminut motsvarar två sekunder.

1. Välj **Incidentvakt** och tryck **Testkör**. På mobilen öppnas testpanelen över hela arbetsytan.
2. Välj **ServiceNow**, ändra vid behov rubriken och tryck **Testa incident**. Kör samma händelse igen. En oförändrad incident ska ignoreras.
3. Byt till **Teams** och skriv `Har vi några P1?`. Tryck **Visa körning** för att följa filtreringen.
4. Välj **Ny agent**. Ange namn, välj källor och spara regler. En ny agent är pausad tills du aktiverar den med reglaget bredvid namnet. Klicka på en nod för att komma till dess inställningar.
5. Prova att stänga webbläsaren. Låt servern gå. Ändra rubriken på första incidenten i `data/lab/incidenter.json` efter första kontrollen. Efter drygt tio sekunder syns ändringen under **Körningar** när du öppnar sidan igen. Testpanelen har egna tillfälliga incidenter och skriver aldrig till den filen.

Den privata webbdemon sparar agenter i webbläsarens lokala lagring. Testchatten försvinner vid omladdning. Använd **Anslutningar → Exportera** för att flytta agenter till servern. Import ersätter arbetsytans konfiguration efter bekräftelse. Stäng av livekopplingar först. Använd bara påhittad information i webbdemon.

## Regler och svar

En Teams-agent reagerar på omnämnanden som innehåller eventuellt nyckelord. När ServiceNow är påslaget kan du avgränsa till en tilldelad grupp och en lägsta angelägenhetsgrad. P1 är högst. Agenten förstår exakta nummer som `INC001042`, prioritet som `P2` och ordstammen `kritisk` för P1. Andra frågor ger en sammanställning av urvalet. Grupper matchas på visningsnamn. Beskrivningen i flödet är dokumentation.

En tom svarsmall ger ett standardsvar. Exempel på egen mall är `{agent} hittade {antal} incidenter. Första träffen tillhör {grupp}.` Fälten id, rubrik, grupp och prioritet avser första träffen. Upp till fem kort följer med. Svar hämtar aldrig ärenden utanför agentens filter. När svar är avstängda sparas resultat bara i körningsloggen.

## Server för kontinuerlig drift

`npm start` startar webbgränssnitt och arbetare på en maskin med Node.js 24. Kör en enda instans under en processhanterare med automatisk omstart och en beständig datakatalog. När datorn eller processen stängs av upphör bevakningen. Detta är en prototyp för en administratör. Administrationsgränssnittet saknar användarinloggning och lyssnar enbart på lokal loopback. Exponera aldrig administrationsporten via internet eller en delad proxy.

Utan angivna agent-id:n startar inga externa anslutningar. Välj en godkänd testmiljö och injicera bara de variabler som behövs via driftmiljöns hemlighetshanterare. Variabler läses vid start. Skriv inte in hemligheter i testpanelen, källkoden eller agentmallarna.

| Variabel | Funktion |
| --- | --- |
| RELAY_PORT | Lokal administrationsport, normalt 3410 |
| RELAY_DATA | Sökväg till beständig SQLite-katalog, normalt data |
| RELAY_LIVE_IDS | Kommaseparerade godkända agent-id:n från Inställningar, exempelvis incidentvakt,support |
| RELAY_DEFAULT_ID | Agent som svarar vid ett enkelt omnämnande av Relay. Normalt incidentvakt |
| SNOW_INSTANCE | Första delen av instansens adress före .service-now.com |
| SNOW_TOKEN | Bearer-token från godkänd ServiceNow-anslutning. Förnya före utgång och starta om processen |
| SNOW_USER och SNOW_PASSWORD | Alternativ om organisationen uttryckligen tillåter ett separat läskonto med Basic-autentisering |
| TEAMS_CLIENT_ID, TEAMS_CLIENT_SECRET, TEAMS_TENANT_ID | Microsofts botregistrering och organisation |
| TEAMS_CHANNEL_ID | ID för den enda godkända Teams-kanalen |
| TEAMS_USERS | Kommaseparerade Entra-objekt-id:n för tillåtna avsändare |
| TEAMS_PORT | SDK-port för inkommande botmeddelanden, normalt 3978 |
| RELAY_ALLOW_ALERTS | Värdet yes krävs för utgående kanallarm. Dessutom måste agenten ha aviseringar påslagna |

### ServiceNow

Använd ett dedikerat konto med enbart läsbehörighet via Table API för tillåtna poster i incident. Avgränsa i ServiceNow med ACL. Kontot måste få läsa number, priority, short_description och assignment_group. Servern hämtar aktiva incidenter med GET, 100 åt gången och högst 20 sidor per kontroll. Agenternas grupp- och prioritetsfilter tillämpas lokalt. Begränsa därför kontots åtkomst redan vid källan. Inga ärenden skapas, ändras eller stängs.

Första kontrollen och varje filterbyte sparar ett utgångsläge. Följande kontroller tar upp nytillkomna incidenter eller ändringar i rubrik, grupp eller prioritet inom urvalet. Stängda incidenter försvinner ur urvalet utan larm. En incident som både öppnas och stängs mellan två kontroller kan missas. Samtidiga läsningar delas och svar kan återanvändas i upp till 15 sekunder.

### Microsoft Teams

1. Registrera en bot för en enda organisation i organisationens godkända Azure- och Teams-miljö. Aktivera Teams-kanalen. Aktivera HTTPS med certifikat och dirigera endast `POST /api/messages` till botporten. Microsofts SDK validerar aktiviteterna. Behåll autentisering påslagen.
2. Ange variablerna i tabellen. Ange även RELAY_DEVELOPER, RELAY_WEB, RELAY_PRIVACY och RELAY_TERMS för organisationsnamn och giltiga HTTPS-adresser till er webbplats, integritetspolicy och användarvillkor.
3. Kör `npm run teams` för att skapa `out/Relay-Teams.zip` med manifest och ikoner. Paketet innehåller botens klient-id och de publika organisationsuppgifterna. Inga nycklar går med. Låt administratören validera och godkänna paketet innan installation i teamet.
4. Starta servern. Välj boten i Teams omnämnandemeny. Skriv exempelvis `@Relay Incidentvakt Har vi några P1?` eller `@Relay Support Hej`. Bara den registrerade boten kan taggas. Agentnamnet efter omnämnandet väljer regeluppsättning. Utan namn väljs standardagenten. Svaret går i samma tråd. Privata chattar stöds inte.
5. Låt proaktiva kanalaviseringar vara avstängda tills kanalens medlemmar får se alla berörda incidentuppgifter. Behörighetslistan för avsändare begränsar vem som får fråga. Alla som kan läsa kanalen kan se svaren.

### Avgränsningar

- Anpassat för en administratör, en bot, en kanal och en ServiceNow-instans. Genomför behörighetsgranskning och ett riktigt integrationstest i testmiljö före drift.
- Använd en dedikerad, skyddad server. SQLite lagrar bland annat frågor, ärendenummer, rubriker, grupper, svar och mallar i klartext. Skydda lagringsvolymen. De senaste 500 körningarna sparas och 100 visas. Grunddata och filter sparas separat. Import och radering av agenter rensar inte tidigare poster.
- Samma Teams-aktivitet behandlas högst en gång inom sju dagar. Baslinjer sparas före kanallarm. Vid leveransfel kan ett svar eller larm utebli. Fel loggas utan automatisk omsändning. Tjänsten ersätter inte en jourkedja.
- Relay är regelstyrt. En ny extern tjänst kräver en ny adapter och händelsetyp. Se server/connectors.js för anslutningar, server/runner.js för schemaläggning och shared/engine.js för gemensamma beslut.

## Kontrollera installationen

```sh
npm test
npm run build
npm run sandbox
npm run test:browser
```

Webbläsartestet använder Chrome eller Chromium. Sätt CHROME_PATH om sökvägen behöver anges. Testerna använder syntetiska ärenden och lokala anslutningar. Inga meddelanden skickas till Teams.
