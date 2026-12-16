# Relay

Bygg och prova egna agenter för Teams och ServiceNow. Välj regler, en lokal språkmodell eller en leverantör via ett inloggat terminalprogram. Testpanelen simulerar Teams och ServiceNow. Modellanrop och tillåtna MCP-anrop körs på riktigt i serverversionen.

## Starta utan terminal

1. Öppna [Build Relay](https://github.com/sockulags/relay/actions/workflows/build.yml), välj en godkänd körning och hämta **Relay-Windows-x64**, **Relay-Mac-Apple-Silicon** eller **Relay-Linux-x64** under Artifacts. GitHub kräver inloggning. Packa upp hela arkivet och eventuellt inre arkiv. Behåll mappen på en fast plats.
2. Öppna **Relay.exe**, **Relay.app** eller **Relay**. Paketen innehåller egen körmiljö. De är testbyggen utan betrodd utgivarsignatur eller Apple-notarisering. Följ organisationens regler för appar. Använd vid behov en godkänd installation från IT.
3. Klicka på **Teams-bot**. För att prova appen utan Microsoft-konto kan du direkt använda testpanelen med fiktiva incidenter. Den skickar inget till Teams.

### Från Microsoft-konto till första svar

Använd skrivbordsappen med ett Microsoft-arbetskonto eller skolkonto i en testorganisation. Välj ett team och en standardkanal utan känsligt material. Du behöver rätt att registrera appar, skapa klienthemligheter och installera egna Teams-appar. Privata Microsoft-konton stöds inte.

1. Välj **Teams-bot → Logga in med Microsoft**. Microsoft öppnas i din webbläsare. Gå tillbaka till Relay efter inloggningen.
2. Kontrollera kontot och organisations-ID. Välj om du vill spara boten med datorns nyckelskydd. Bekräfta att du får registrera appen och tryck **Skapa Relay-bot**. Först nu skapas en Entra-app för organisationen, en klienthemlighet, en Teams-app och en Teams-hanterad bot med Socket Mode.
3. Klicka på **Lägg till i Teams**, välj **Lägg till i ett team** och bekräfta teamet hos Microsoft. Gå tillbaka till Relay. Om teamet inte syns, omnämn **@Relay** i kanalen med samma konto. Under installationen hjälper det boten hitta teamet utan att skicka svar. Du kan också klistra in en kanallänk.
4. Välj kanal och agent. Börja med **Support** som använder regler. Klicka på **Starta boten** och skriv **@Relay Hej!** i kanalen. Välj Relay i förslagslistan. Bara kontot som registrerade boten kan fråga. Alla i kanalen ser svaren.

Den medföljande [Teams Developer CLI](https://www.npmjs.com/package/@microsoft/teams.cli) använder de delegerade behörigheterna `AppDefinitions.ReadWrite` för Teams Developer Portal och `Application.ReadWrite.All` för Microsoft Graph. Den senare är en bred behörighet för att hantera appar. IT kan behöva godkänna verktyget och installationen av egna appar. Relay hämtar kanaler via boten i teamet där du installerat den. Du behöver ingen Azure-prenumeration eller publik adress för snabbguiden.

**Om anslutningen dröjer** väljer du **Anslut igen**. Med sparad bot kan du även öppna Relay igen och fortsätta installationen. Utan sparad bot försvinner den lokala hemligheten när processen avslutas. Vid ett avbrutet skapande kan resurser finnas kvar. Kontrollera [Entra](https://entra.microsoft.com/) och [Teams Developer Portal](https://dev.teams.microsoft.com/) innan du försöker igen. Att glömma boten i Relay tar bara bort den lokala anslutningen. Se [integritet](PRIVACY.md) och [användning](TERMS.md).

### Ansluta en befintlig bot

Välj **Jag har redan en bot** om IT sköter registreringarna, du behöver en annan anslutning eller du vill ange flera tillåtna användare. Serverversionen och Linux under WSL använder den manuella guiden. Webbdemon och övningsläget saknar skarp Teams-anslutning.

1. **Microsoft**. Skapa eller välj en app för en enda organisation i [Microsoft Entra](https://entra.microsoft.com/). Kopiera program-ID, katalog-ID och klienthemlighetens värde. Klicka på **Verifiera och fortsätt**. Relay begär en token för boten direkt från Microsoft. Den här kontrollen verifierar appens inloggning. Kanal och svar verifieras först vid ett riktigt meddelande.
2. **Kanal & agent**. I Teams väljer du Kopiera länk till kanal. Klistra in länken och ditt eget objekt-ID från Entra → Användare. Börja med **Support**. Den svarar utan AI och ServiceNow. Guiden kopplar en aktiv agent till en kanal. Privatchattar ingår inte. Endast listade användare får fråga men hela kanalen ser svaren.
3. **Teams-app**. Koppla botregistreringen till samma program-ID. Välj rätt anslutningssätt nedan. Ange organisationens namn och publika HTTPS-länkar. Hämta **Relay-Teams.zip** och [installera den i teamet](https://learn.microsoft.com/en-us/microsoftteams/platform/concepts/deploy-and-publish/apps-upload). Filen innehåller manifest och ikoner. Om appen redan är installerad kan du hoppa över nedladdningen.
4. **Start & test**. Starta boten. Välj Relay i omnämnandemenyn i kanalen och skriv **@Relay Hej!**. Support ber dig beskriva problemet. Följ den senaste händelsen i guiden. Vid fel kontrollerar du bland annat organisation, kanal, avsändare, nyckelord och modell. **Koppla från och glöm boten** stoppar lyssnaren och raderar den sparade profilen. Botregistreringen hos Microsoft ligger kvar.

**WebSocket** är Microsoft Teams SDK:s experimentella Socket Mode för lokal utveckling med nya botar. Det kräver stöd för Socket Mode hos Microsoft och tillåten utgående trafik. Ingen publik port används. Om boten saknar stöd väljer du HTTPS.

**HTTPS** passar en befintlig [Azure Bot](https://learn.microsoft.com/en-us/azure/bot-service/bot-service-quickstart-registration?view=azure-bot-service-4.0). Aktivera [Microsoft Teams under Channels](https://learn.microsoft.com/en-us/azure/bot-service/channel-connect-teams?view=azure-bot-service-4.0). Din organisation behöver ordna en publik HTTPS-adress. Sätt Messaging endpoint till exempelvis `https://bot.example.org/api/messages`. Vidarebefordra endast POST på den sökvägen till botport 3978. Relay lyssnar på HTTP bakom er HTTPS-proxy och kontrollerar Microsofts autentisering. Dela aldrig administrationsporten. En startad lyssnare bekräftar inte att Microsoft når den.

**Bakgrundsdrift** håller appen igång när du stänger fönstret. På Windows och macOS kan den även starta vid inloggning. Öppna appen igen eller välj Avsluta Relay via ikonen i meddelandefältet eller menyraden. Datorn måste vara vaken och användaren inloggad. På Linux krävs skrivbordsmiljö med stöd för statusikoner för att se ikonen. Det här är en process för den inloggade användaren.

**Lagring**. Relay använder en privat lokal port i skrivbordsappen. Inställningar och historik lagras i appens användarkatalog. Guidens hemlighet ligger först i processens minne. Vid manuell installation gäller en verifiering i 30 minuter före start. För att återansluta vid start, välj Kom ihåg boten innan du startar den. Det valet visas bara om Electron safeStorage har operativsystemets nyckelskydd. Den krypterade profilen innehåller även klienthemligheten. Övrig historik och agentinställningar i SQLite är fortfarande i klartext. Serverversionen av guiden behåller anslutningen under processen. En installation som styrs av miljövariabler hanteras som tidigare.

**AI-leverantörer** i guiden öppnar den installerade klientens egen inloggning och kontrollerar status. Installera leverantörens officiella klient separat om den saknas. Vissa klienter kräver egna installationssteg eller att du slutför inloggningen utanför Relay. Ollama kontrolleras via den lokala modellistan. Välj agentens svarsmotor under AI och verktyg och prova ett modellsvar med Testkör. Tillåt AI för Teams uttryckligen när du väljer agent. Personliga molnklienter är begränsade till en avsändare i guiden. Använd bara ditt eget objekt-ID. Verifiera alltid vad din plan och arbetsgivare medger. Vid byte av svarsmotor behöver boten anslutas på nytt.

### Bygga skrivbordsappen från källkod

Kör `npm ci`, `npm ci --prefix desktop`, `npm run build` och `npm run desktop` på önskad plattform med Node.js 24. Resultatet hamnar i `out/desktop`. Kör `npm run test:desktop` från projektmappen med tillgång till grafiskt skrivbord. `npm run test:setup` testar den manuella guiden med simulerad Entra-verifiering och lokal Teams-lyssnare samt snabbguiden med simulerad registrering, installation och kanalval. Testerna skapar inga appar i Microsoft. Vid uppgradering av den låsta CLI-versionen behöver dess interna inloggnings- och registreringsfunktioner samt hanteringen av tokenlagring granskas på nytt.

## Testa utan företagskonton

Använd Node.js 24 med npm. Kör från projektmappen.

```sh
npm ci
npm run build
npm run lab
```

Öppna [Relay](http://127.0.0.1:3410) i webbläsaren. I övningsläget är Teams och ServiceNow avstängda och varje schemaminut motsvarar två sekunder.

1. Välj **Incidentvakt** och tryck **Testkör**. På mobilen öppnas testpanelen över hela arbetsytan.
2. Välj **ServiceNow**, ändra vid behov rubriken och tryck **Testa incident**. Kör samma händelse igen. En oförändrad incident ska ignoreras.
3. Byt till **Teams** och skriv `Har vi några P1?`. Tryck **Visa körning** för att följa filtreringen.
4. Välj **Ny agent**. Ange namn, välj källor och spara regler. En ny agent är pausad tills du aktiverar den med reglaget bredvid namnet. Klicka på en nod för att komma till dess inställningar.
5. Prova att stänga webbläsaren. Låt servern gå. Ändra rubriken på första incidenten i `data/lab/incidenter.json` efter första kontrollen. Efter drygt tio sekunder syns ändringen under **Körningar** när du öppnar sidan igen. Testpanelen har egna tillfälliga incidenter och skriver aldrig till den filen.

Den privata webbdemon sparar agenter i webbläsarens lokala lagring. Testchatten försvinner vid omladdning. Använd **Anslutningar → Exportera** för att flytta agenter till servern. Import ersätter arbetsytans konfiguration efter bekräftelse. Stäng av livekopplingar först. Använd bara påhittad information i webbdemon.

## Skapa en AI-agent

1. Välj **Ny agent** och kalla den exempelvis *Jour*. Välj Teams och ServiceNow eller bara en av händelsekällorna. Välj en svarsmotor. Den nya agenten är pausad.
2. Öppna **AI och verktyg**. Skriv vad agenten ska göra. Ett förslag är *Svara på svenska. Slå upp journumret med demo__jour när någon frågar om jouren. Ange alltid incidentnumret om det finns. Gissa aldrig orsaken.*
3. Markera **demo__jour** och spara. Slå på agenten. Välj **Testkör** och skriv **Använd demo__jour med system Inloggning. Vilket är journumret?** i testpanelen. Testservern svarar med ett påhittat nummer, 7312. **Visa körning** visar vilka verktyg modellen faktiskt anropade. En modell kan göra fel även med samma instruktioner.
4. Prova **Lägg till verktyg**. Exemplet *kontakt* är en egen uppslagstabell. Redigera nycklarna och välj **Slå upp** för att testa utan modell. Spara sedan och fråga **Slå upp Driftteamet med kontakt. Vilket nummer?**. Kontrollera att anropet syns i körningen. Du kan lägga till fem tabeller per agent.
5. Under **Inställningar** anger du källor, nyckelord, grupper och vilka meddelanden som får skickas. Dessa regler tillämpas före modellen. Den kan varken aktivera en ny kanal eller utöka incidenturvalet.

### Välj var agenten och modellen körs

Agenten är en konfiguration i Relay. Själva processen körs där du startar Node.js. Ett byte av modell flyttar inte övervakningen. Du kan stänga fliken men datorn måste vara på och vaken. För kontinuerlig drift behövs en beständig maskin med samma program, lagring och godkända inloggningar. Den fristående webbdemon sparar konfigurationer, testar regler och gör manuella uppslag. Den har ingen åtkomst till dina lokala terminalprogram.

| Svarsmotor | Innan du startar Relay | Vad som händer vid en körning |
| --- | --- | --- |
| Regler | Inget konto behövs | Förinställt svar eller svarsmall |
| [Codex](https://developers.openai.com/codex/noninteractive/) | Installera Codex CLI, kör `codex login` och välj ChatGPT | `codex exec` med skrivskydd och en tillfällig session |
| [Claude Code](https://code.claude.com/docs/en/cli-reference) | Installera Claude Code och välj abonnemang vid `claude auth login` | `claude --print` med inbyggda verktyg avstängda |
| [Antigravity](https://antigravity.google/docs/cli/headless/) | Installera den officiella CLI-versionen och kör `agy login` | Maskinläsbart strömningsläge med `--input-format stream-json`, planläge och begränsningar för verktyg |
| [Ollama](https://ollama.com/) | Kör Ollama lokalt och hämta modellen med `ollama pull qwen3:1.7b` | Lokal inferens via 127.0.0.1 på port 11434. Inga CLI-abonnemang behövs |

**Anslutningar** visar vilka program som hittades vid serverstart. Kontrollera din inloggning i leverantörens terminalprogram med samma operativsystemskonto som kör Relay. Starta om Relay efter installation. Använd vid behov en absolut sökväg via RELAY_CODEX_BIN, RELAY_CLAUDE_BIN eller RELAY_ANTIGRAVITY_BIN. Använd moderna originalprogram för Linux eller macOS. WSL med Linux-versioner är lämpligt för Windows. Windows-specifika skalstartare har inte testats. Ett tomt modellfält använder leverantörens standardval, för Ollama används qwen3:1.7b.

**Abonnemang och data.** Relay startar leverantörens officiella program och använder programmets egen inloggning. Relay läser aldrig av inloggningstoken och skickar inte vidare API-nyckelvariabler till programmet. Ett program på datorn kan ha en annan faktureringsmetod konfigurerad. Kontrollera alltid kontotyp, kvot, eventuella extrakostnader och om leverantören tillåter automatiserad användning för din plan. Dela inte ett personligt abonnemang med kollegor eller kunder. Före företagsdrift behövs godkänd licens, behörigheter och datahantering. Den här versionen har inga direkta API-nyckelkopplingar för molnmodeller.

Även testkörning med en molnmodell skickar agentinstruktion, inkommande text, upp till fem filtrerade ärenden, verktygsbeskrivningar och eventuella resultat till leverantören. Använd syntetiska data tills ni godkänt flödet. Terminalprogrammen styr själva sin lokala historik och sina säkerhetsgränser. Kör Relay under ett separat konto med minimal behörighet utan egna automatiska hookar. En temporär arbetsmapp och verktygsbegränsningar ger ingen fullständig isolering. Importera bara granskade agenter. Namn, instruktioner och tabellvärden följer med vid export.

### Verktyg genom MCP

Exemplet `mcp/demo.js` är en fungerande MCP-server som kan köras även av en annan klient med `node mcp/demo.js`. För en egen server använder du vanligt serverläge med `npm start` och anger sökvägen till en betrodd JSON-fil via RELAY_MCP_CONFIG. Övningsläget använder endast den medföljande testservern. Följande exempel visar formatet för lokala processer och Streamable HTTP. Byt ut värdena mot dina egna.

```json
{
  "servers": [
    {
      "id": "rutiner",
      "command": "/usr/bin/node",
      "args": ["/srv/mcp/rutiner.js"],
      "allow": ["lookup"],
      "passEnv": [],
      "test": true
    },
    {
      "id": "internal",
      "url": "https://mcp.example.org/mcp",
      "tokenEnv": "INTERNAL_MCP_TOKEN",
      "allow": ["get_status"],
      "test": false
    }
  ]
}
```

- Serverns id, program, argument och adresser bestäms på servern. Installera endast betrodda program. En stdio-server kör kod med Relay-kontots rättigheter. Lägg aldrig hemligheter i argument, filnamn eller webbläsaren.
- Verktyget måste finnas på serverns lista, uppge `readOnlyHint: true`, inte uppge destruktiv åtkomst och dessutom väljas för agenten. Granska verktygen själv. MCP-annoteringar är information från servern, ingen behörighetskontroll i tjänsten.
- Använd `test: true` endast för verktyg som får anropas på riktigt från testpanelen. En agent med ett otillåtet verktyg stoppas där. Serverns katalog läses vid start. Verktygsbeskrivning och schema kontrolleras igen vid anrop. Ändringar kräver omstart.
- Modellen får använda högst tre verktyg och fyra modellomgångar per händelse. Tidsgränsen är två minuter för en AI-körning och högst tre AI-körningar tillåts samtidigt. För Teams och incidenter måste du dessutom aktivera bakgrunds-AI per agent. När en ändringskontroll har många träffar får högst fem en AI-sammanfattning. Vid modellfel behåller bevakningen en faktabaserad incidentnotis. Ett misslyckat AI-svar på en direkt fråga loggas utan att skickas.

### Gemensamt gränssnitt

`server/providers.js` innehåller adaptrar med metoden `complete({ model, prompt, signal, requested })`. Den returnerar text. `server/agent.js` äger åtkomstkontroll, verktygsval, JSON-validering och körningsspår. Modellen får begära ett verktyg eller lämna ett svar. För att lägga till en framtida API-leverantör registrerar du ett id i `shared/agents.js`, implementerar samma metod och lägger till adaptern i `makeProviders`. Händelser och MCP behöver inte ändras.

## Regler och svar

En Teams-agent reagerar på omnämnanden som innehåller eventuellt nyckelord. När ServiceNow är påslaget kan du avgränsa till en tilldelad grupp och en lägsta angelägenhetsgrad. P1 är högst. Agenten förstår exakta nummer som `INC001042`, prioritet som `P2` och ordstammen `kritisk` för P1. Andra frågor ger en sammanställning av urvalet. Grupper matchas på visningsnamn. Beskrivningen i flödet är dokumentation.

I regelläget ger en tom svarsmall ett standardsvar. Exempel på egen mall är `{agent} hittade {antal} incidenter. Första träffen tillhör {grupp}.` Fälten id, rubrik, grupp och prioritet avser första träffen. Upp till fem kort följer med. Svar hämtar aldrig ärenden utanför agentens filter. När svar är avstängda sparas resultat bara i körningsloggen.

## Server för kontinuerlig drift

`npm start` startar webbgränssnitt och arbetare på en maskin med Node.js 24. Kör en enda instans under en processhanterare med automatisk omstart och en beständig datakatalog. När datorn eller processen stängs av upphör bevakningen. Detta är en prototyp för en administratör. Administrationsgränssnittet saknar användarinloggning och lyssnar enbart på lokal loopback. Exponera aldrig administrationsporten via internet eller en delad proxy.

Utan angivna live-id:n eller en aktiverad bot i guiden startar inga Teams- eller ServiceNow-anslutningar. Välj en godkänd testmiljö och injicera bara de variabler som behövs via driftmiljöns hemlighetshanterare. Variabler läses vid start. Skriv inte in hemligheter i testpanelen, källkoden eller agentmallarna.

| Variabel | Funktion |
| --- | --- |
| RELAY_PORT | Lokal administrationsport, normalt 3410 |
| RELAY_DATA | Sökväg till beständig SQLite-katalog, normalt data |
| RELAY_LIVE_IDS | Kommaseparerade godkända agent-id:n från Inställningar, exempelvis incidentvakt,support |
| RELAY_AI_IDS | Kommaseparerade agent-id:n som får anropa modeller i bakgrunden. Utanför övningsläget krävs även RELAY_LIVE_IDS. Manuella tester behöver ingen av dessa listor |
| RELAY_MCP_CONFIG | Sökväg till lokal JSON-konfiguration för MCP |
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
- Egna läsverktyg kan anslutas via MCP. En ny händelsekälla kräver en adapter och händelsetyp. Se server/connectors.js för anslutningar, server/runner.js för schemaläggning och shared/engine.js för gemensamma beslut.

## Kontrollera installationen

```sh
npm test
npm run build
npm run sandbox
npm run test:browser
```

Webbläsartestet använder Chrome eller Chromium. Sätt CHROME_PATH om sökvägen behöver anges. Testerna använder syntetiska ärenden och lokala anslutningar. Inga meddelanden skickas till Teams.

Kör även `npm run test:ollama` om du har qwen3:1.7b lokalt. Det testar verklig inferens mot de båda testnumren. Resultatet kan variera med modell och version. De tre abonnemangskopplingarna testas med lokala testprogram utan abonnemang.
