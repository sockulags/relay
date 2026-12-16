# Integritet i Relay för Teams

Relay är ett lokalt testverktyg. Den som driver installationen väljer var Relay körs, vilka agenter som används och vem som får fråga. Kontakta den personen eller din organisations IT för frågor om just din installation, åtkomst eller radering. Använd påhittade uppgifter i tester.

## Konto och bot

Vid automatisk installation öppnas Microsofts inloggning i webbläsaren genom den medföljande Teams Developer CLI. Relay får kontonamn, organisations-ID och användarens objekt-ID för att visa vem som registrerar boten och begränsa åtkomsten. CLI-processen använder en tillfällig inloggningssession för Microsoft Graph och Teams Developer Portal. Webbläsaren kan komma ihåg din Microsoft-inloggning separat.

När du godkänner registreringen skapas en app, en bot och en klienthemlighet i din Microsoft-miljö. Relay använder hemligheten lokalt för att ansluta boten. Om du väljer att spara anslutningen skyddas den med operativsystemets nyckelskydd i skrivbordsappen. Det valet gäller även en påbörjad installation.

## Kanal och svar

Microsoft skickar Teams-händelser till boten. Vid installation eller omnämnande kan Relay läsa teamets namn och kanallista. Guiden begär ingen chatthistorik. Relay kontrollerar organisation, kanal, avsändarens objekt-ID och omnämnande innan agenten körs. Alla som kan läsa kanalen kan se svaret.

Operatören kan välja en AI-leverantör, egna verktyg eller andra tjänster. Frågor, instruktioner, verktygsdata och svar kan då behandlas av dessa tjänster enligt deras villkor. Fråga operatören vilka anslutningar som används innan du skickar information.

## Lagring och radering

Relay lagrar inställningar och körhistorik lokalt i SQLite. Historiken kan innehålla meddelanden, incidentdata och svar. Den skyddas inte av botens nyckelskydd. Operatören ansvarar för åtkomst, lagringstid och säkerhetskopior.

**Koppla från och glöm boten** tar bort den lokalt sparade botanslutningen. Agentinställningar och körhistorik finns kvar tills operatören raderar dem. Ta bort Teams-appen, boten och Entra-registreringen separat hos Microsoft. Teams-meddelanden och eventuella kopior hos andra tjänster omfattas av respektive tjänsts och organisationens regler.
