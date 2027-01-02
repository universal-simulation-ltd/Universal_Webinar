import type { Article } from './types'

const articles: Article[] = [
  {
    id: 'what-is-a-webinar',
    title: 'Was ist ein Webinar?',
    summary: 'Wie sich ein Webinar von einem Videoanruf unterscheidet und wer was macht.',
    group: 'Grundlagen',
    body: `Ein Webinar ist eine Live-Veranstaltung im Internet: Ein Gastgeber oder eine kleine Zahl von Vortragenden präsentiert vor einem Publikum, das von überall aus zusieht und mitmacht. Das Wort ist eine Verschmelzung von „Web“ und „Seminar“.

## Der Unterschied zu einem Videoanruf

Bei einem Videoanruf ist meist jeder mit Kamera zu sehen, und jeder kann sprechen. Ein Webinar ähnelt eher einem Vortrag in einem Saal:

- **Der Gastgeber leitet die Bühne.** Er präsentiert, teilt Material und entscheidet, wer sonst noch zu hören ist.
- **Das Publikum schaut zu.** Teilnehmende sehen und hören die Bühne, sind selbst aber nicht mit Kamera zu sehen.
- **Das Publikum macht trotzdem mit.** Es kann im Chat schreiben, Reaktionen senden und um das Wort bitten. Wenn der Gastgeber zustimmt, geht die Person kurz auf Sendung und schaut danach wieder zu.

Diese Form macht Webinare für größere Gruppen geeignet, denn ein Raum mit fünfzig oder fünfhundert Menschen versinkt nicht im Durcheinander.

## Vor und nach dem Live-Teil

Ein Webinar ist mehr als die Stunde, die es dauert. Üblicherweise melden sich die Leute vorab an, erhalten eine Bestätigung und Erinnerungen, nehmen am Tag selbst teil und hören danach noch einmal vom Gastgeber, oft mit einem Link zu einer Aufzeichnung. Universal Webinar übernimmt jeden dieser Schritte, sodass ein Gastgeber alles von einem Ort aus erledigen kann.

## In Echtzeit

Alles im Raum geschieht in Echtzeit. Zwischen dem Moment, in dem der Gastgeber spricht, und dem Moment, in dem das Publikum es hört, liegt eine Verzögerung von etwa einem Augenblick. Deshalb treffen Fragen im Chat manchmal erst ein, wenn der Gastgeber schon weitergemacht hat. Es lohnt sich, nach einer Frage an das Publikum eine kurze Pause zu lassen.`,
  },
  {
    id: 'how-live-video-reaches-you',
    title: 'Wie Live-Video alle erreicht',
    summary: 'Der Weg von der Kamera des Gastgebers zu jedem Bildschirm im Raum.',
    group: 'Grundlagen',
    body: `Wenn ein Gastgeber live geht, werden Kamera und Mikrofon von seinem Browser erfasst, komprimiert und über das Internet an einen Videodienst gesendet. Dieser Dienst leitet den Stream an den Browser jedes Teilnehmenden weiter, der ihn entpackt und abspielt. Der ganze Weg dauert meist deutlich weniger als eine Sekunde.

## Warum ein Videodienst dazwischen sitzt

Der Computer des Gastgebers könnte sein Video auch direkt an jeden Teilnehmenden senden, doch dann müsste derselbe Stream einmal pro Person verschickt werden, und bei einem Heimanschluss ist die Upload-Kapazität schnell erschöpft. Stattdessen sendet der Gastgeber einen einzigen Stream an den Dienst, und der Dienst übernimmt es, ihn an alle zu verteilen. Genau das ermöglicht es einem Webinar, ein großes Publikum zu erreichen, ohne dass der Gastgeber einen besonderen Anschluss braucht.

## Die Technik dahinter

Universal Webinar nutzt WebRTC, den in moderne Browser eingebauten Standard für Live-Audio und -Video, zusammen mit einem Videodienst namens LiveKit, der die Streams weiterleitet. Es muss nichts installiert werden: Der Browser erledigt alles.

## Wenn das Bild wackelt

Live-Video passt sich an die vorhandene Verbindung an. Wird deine Verbindung langsamer, kann das Bild unschärfer werden oder kurz stehen bleiben, während der Ton weiterläuft, denn der Stream gibt dem Live-Bleiben Vorrang vor der Bildschärfe. Einige praktische Tipps:

- Für Gastgeber und alle, die auf Sendung gehen, bringt eine Kabelverbindung oder ein Platz nahe am WLAN-Router den größten Unterschied.
- Wenn du andere Apps schließt, die das Internet stark nutzen, etwa große Downloads oder andere Videoanrufe, wird Kapazität frei.
- Bleibt das Video dauerhaft eingefroren, verbindet dich ein Neuladen der Seite meist wieder mit dem Raum.

## Deine Kamera und dein Mikrofon

Teilnehmende empfangen nur Video. Deine eigene Kamera und dein Mikrofon werden nie verwendet, es sei denn, der Gastgeber holt dich auf Sendung und du schaltest sie dann selbst ein. Beim ersten Mal fragt dein Browser dich um Erlaubnis.`,
  },
  {
    id: 'registering-and-joining',
    title: 'Anmelden und teilnehmen',
    summary: 'Die Bestätigung, die Erinnerungen und der Teilnahmelink, und was ein Gastgeber verlangen kann, bevor du hineinkommst.',
    group: 'So funktioniert es',
    body: `## Anmelden

Für die Anmeldung werden dein Name und deine E-Mail-Adresse abgefragt, dazu Antworten auf eventuelle Fragen, die der Gastgeber hinzugefügt hat. Du brauchst kein Konto.

Nach der Anmeldung erhältst du eine Bestätigungs-E-Mail mit den Details der Sitzung, eine Einladung, die du in deinen Kalender übernehmen kannst, und deinen eigenen persönlichen Teilnahmelink. Dieser Link bringt dich auf jedem Gerät direkt hinein, ohne dass du deine Angaben erneut eingeben musst. Es lohnt sich also, ihn aufzubewahren.

## Erinnerungen und Nachbereitung

Sofern der Gastgeber sie nicht abgeschaltet hat, erhältst du außerdem:

- eine Erinnerung innerhalb der 24 Stunden vor Beginn der Sitzung;
- eine zweite Erinnerung etwa eine Stunde vor Beginn;
- eine Nachricht nach dem Ende, die sich für deine Teilnahme bedankt oder, falls du es verpasst hast, darauf hinweist. Fügt der Gastgeber einen Link zu einer Aufzeichnung hinzu, ist er enthalten. Diese Nachricht wird verschickt, sobald der Gastgeber eine Aufzeichnung hinzugefügt hat, oder einen Tag nach dem Ende des Webinars, falls er das nicht getan hat.

Jede E-Mail enthält denselben persönlichen Teilnahmelink. Gastgeber können die Bestätigung, die Erinnerungen und die Nachbereitung getrennt ein- oder ausschalten.

## Was ein Gastgeber verlangen kann

Gastgeber können den Zugang auf verschiedene Weise einrichten:

- **Freigabe**: deine Anmeldung wartet, bis der Gastgeber sie freigibt. Die Bestätigungs-E-Mail mit deinem Teilnahmelink wird erst verschickt, wenn du freigegeben wurdest.
- **Platzbegrenzung**: ist das Webinar voll, landen neue Anmeldungen auf einer Warteliste, und die Personen rücken automatisch nach, wenn ein Platz frei wird.
- **Offener Teilnahmelink**: der Gastgeber kann Leuten erlauben, am Tag selbst ohne vorherige Anmeldung teilzunehmen, und diesen Zugang jederzeit schließen. Wer sich bereits angemeldet hat und freigegeben wurde, kommt weiterhin hinein.
- **PIN**: der Gastgeber kann den Raum mit einer PIN schützen. Alle brauchen sie zum Eintreten, auch angemeldete Personen.

Diese Regeln werden vom Dienst geprüft, nicht nur von der Seite, die du siehst.

## Teilnahme am Tag selbst

Öffne deinen Teilnahmelink oder den Link, den der Gastgeber geteilt hat, und gib deinen Namen und deine E-Mail-Adresse ein, falls danach gefragt wird. Dein Browser merkt sie sich für das nächste Mal. Im Raum kannst du zuschauen, im Chat schreiben, Reaktionen senden und die Hand heben, um ums Wort zu bitten.`,
  },
  {
    id: 'hosting-a-webinar',
    title: 'Ein Webinar veranstalten',
    summary: 'Dein Verwaltungslink, live gehen, Fragen annehmen und abschließen.',
    group: 'So funktioniert es',
    body: `## Einrichtung

Du kannst die Details eines neuen Webinars ausfüllen, ohne dich anzumelden. Um live zu gehen oder es zu planen, brauchst du eine kostenlose Universal ID: Wenn du noch keine hast, schickt dir die App einen sechsstelligen Code per E-Mail, und mit dessen Eingabe wird dein Konto erstellt. Das Hosten ist mit einer Universal ID kostenlos. Kostenlose Konten haben ein großzügiges Limit, und falls du es einmal erreichst, schafft das Schließen eines gespeicherten Webinars Platz für das nächste. Ein kostenloses Webinar kann bis zu 25 Personen haben und dauert höchstens 90 Minuten; in den letzten zehn Minuten sieht der Host, wie viel Zeit noch bleibt.

Wenn du ein Webinar erstellst, erhältst du einen **Verwaltungslink**. Er ist der Schlüssel zu deinem Webinar: Wer ihn hat, kann die Einstellungen ändern, die Anmeldungen sehen und den Raum leiten. Dieser Browser merkt ihn sich für dich, aber bewahre eine Kopie an einem sicheren Ort auf, damit du das Webinar auch von einem anderen Gerät aus verwalten kannst, und gib ihn nicht weiter.

## Im Raum

- **Deine Bühne**: deine Kamera und dein Mikrofon werden an alle im Raum übertragen.
- **Ein Dokument teilen**: du kannst ein PDF oder ein Bild auf die Bühne stellen, damit die Teilnehmenden es lesen können. Jede Person scrollt selbst; die Seiten laufen nicht synchron mit deinen.
- **Fragen**: Teilnehmende heben die Hand. Du kannst jemanden auf Sendung holen, wieder herausnehmen, eine Anfrage ablehnen oder eine Person daran hindern, erneut zu fragen, während sie weiterhin zuschauen und im Chat schreiben kann.
- **Anmeldungen**: du siehst, wer sich angemeldet hat, kannst Personen freigeben oder ablehnen, wenn du eine Freigabe verlangst, und eine Warteliste verwalten.

## Abschluss

Wenn die Sitzung endet, fasst die Abschlussseite zusammen, was noch zu tun ist.

1. **Aufzeichnung**: Klicke auf der Bühne auf **Dieses Webinar aufzeichnen**, um in deinem eigenen Browser aufzuzeichnen. Lade sie hoch oder füge den Link zu einer anderen Aufzeichnung ein. Er wird dann in der Nachbereitungs-E-Mail an alle Angemeldeten verschickt.
2. **Deine Liste**: lade eine Tabellendatei mit Namen, E-Mail-Adressen, Antworten, den tatsächlich Erschienenen und allen herunter, die ohne Anmeldung teilgenommen haben.
3. **Der Chat**: Klicke auf **Chat herunterladen**, um eine Tabellendatei mit jeder Nachricht, dem Zeitpunkt und dem eingegebenen Namen zu erhalten. E-Mail-Adressen und entfernte Nachrichten sind nicht enthalten. Das geht auch während des Webinars, dann mit dem bisherigen Chat.
4. **Behalten oder schließen**: wähle **In der Cloud speichern**, um das Webinar und alle Beteiligten so lange zu behalten, wie du möchtest. Oder wähle **Webinar schließen**, um Platz für dein nächstes Webinar zu schaffen. Im kostenlosen Tarif werden ein geschlossenes Webinar und seine Anmeldungen 30 Tage später gelöscht. Lade deine Liste und den Chat also vorher herunter.`,
  },
  {
    id: 'privacy-for-attendees',
    title: 'Deine Privatsphäre als teilnehmende Person',
    summary: 'Was du teilst, wer es sehen kann und wie lange es aufbewahrt wird.',
    group: 'Datenschutz und Sicherheit',
    body: `## Was du angibst

Wenn du dich anmeldest oder teilnimmst, gibst du deinen Namen und deine E-Mail-Adresse an, dazu Antworten auf eventuelle Fragen des Gastgebers. Die App erfasst außerdem, ob du den Raum betreten hast, was du im Chat schreibst, welche Reaktionen du sendest und ob du um das Wort gebeten hast.

## Wer was sehen kann

- **Andere Teilnehmende** sehen deinen Namen neben deinen Chatnachrichten. Deine E-Mail-Adresse sehen sie nicht.
- **Der Gastgeber** sieht deinen Namen, deine E-Mail-Adresse, deine Antworten, ob du teilgenommen hast, und deine Chatnachrichten. Er kann diese Liste herunterladen, wie bei jeder Veranstaltung, die er durchführt, und ebenso den Chat: jede Nachricht, den Zeitpunkt und den Namen, den du eingegeben hast, ohne deine E-Mail-Adresse.
- **Alle im Raum** können dich sehen und hören, wenn der Gastgeber dich auf Sendung holt und du deine Kamera oder dein Mikrofon einschaltest. Andernfalls werden deine Kamera und dein Mikrofon nicht verwendet.

## Die E-Mails, die du erhältst

Deine E-Mail-Adresse wird verwendet, um dir die Bestätigung, die Erinnerungen und die Nachbereitung zu dem Webinar zu schicken, für das du dich angemeldet hast, sofern der Gastgeber diese nicht abgeschaltet hat. Zu diesem Zweck wird sie an den E-Mail-Versanddienst weitergegeben.

## Live-Video und -Audio

Video und Audio werden über verschlüsselte Verbindungen übertragen, wie bei allen WebRTC-Verbindungen. Auf dem Weg zu allen im Raum laufen sie über die Server des Videodienstes, sie sind also nicht Ende-zu-Ende-verschlüsselt. Der Gastgeber kann die Sitzung aufzeichnen. Währenddessen siehst du das Abzeichen „Aufnahme“. Ein Gastgeber kann sie auch mit anderen Werkzeugen aufzeichnen und sollte dir das mitteilen, wenn er es tut.

## Wie lange es aufbewahrt wird

Deine Anmeldung bleibt beim Webinar. Wenn ein Gastgeber im kostenlosen Tarif ein Webinar schließt, werden es und alle Anmeldungen 30 Tage später gelöscht. Ein Gastgeber, der ein Webinar behalten möchte oder einen kostenpflichtigen Tarif nutzt, kann sie länger aufbewahren. Für jede Liste, die der Gastgeber heruntergeladen hat, ist er selbst verantwortlich.

## Was dein Browser sich merkt

Dein Browser merkt sich den Namen und die E-Mail-Adresse, mit denen du teilgenommen hast, damit du sie beim nächsten Mal nicht erneut eingeben musst.`,
  },
  {
    id: 'privacy-for-hosts',
    title: 'Sicherheit für Gastgeber',
    summary: 'Deinen Verwaltungslink schützen, und was öffentlich ist.',
    group: 'Datenschutz und Sicherheit',
    body: `## Dein Verwaltungslink ist der Schlüssel

Wer deinen Verwaltungslink hat, kann dein Webinar leiten: die Einstellungen ändern, die Angaben jeder angemeldeten Person sehen, Leute auf Sendung holen und es schließen. Behandle ihn wie ein Passwort. Füge ihn nicht in den Chat des Raums ein und schicke ihn nicht an Teilnehmende; gib ihnen stattdessen den Teilnahme- oder Anmeldelink.

## Was öffentlich ist und was nicht

- **Öffentlich**: die Details des Webinars wie Titel, Beschreibung, Zeitplan, Firmenname und Logo sind öffentlich, damit die Leute entscheiden können, ob sie kommen.
- **Öffentlich für alle, die den Link haben**: ein Dokument, das du auf der Bühne teilst, und dein Logo werden unter langen, zufälligen Webadressen gespeichert. Wer eine dieser Adressen hat, kann die Datei öffnen. Genau das ermöglicht es allen im Raum, sie zu sehen. Wenn du ein geteiltes Dokument entfernst, wird es gelöscht.
- **Privat**: die E-Mail-Adressen und Antworten der Angemeldeten sowie die PIN des Raums werden nie auf öffentlichen Seiten angezeigt. Sie werden nur an jemanden herausgegeben, der deinen Verwaltungslink vorlegt.

Deine E-Mail-Adresse und ein Aufzeichnungslink, den du hinzufügst, werden nicht auf öffentlichen Seiten angezeigt. Wer sich anmeldet, kann beides sehen: Antworten auf die E-Mails zu deinem Webinar gehen an deine Adresse, und der Aufzeichnungslink steht in der E-Mail zur Nachbereitung.

## Zur PIN des Raums

Eine PIN hält zufällige Besucher fern. Sie wird vom Dienst geprüft, nicht nur von der Seite, und der Dienst begrenzt, wie viele falsche Versuche möglich sind. Trotzdem ist eine PIN eine kurze Zahl. Sie eignet sich daher eher dafür, eine Veranstaltung geordnet zu halten, als etwas wirklich Sensibles zu schützen. Verwende eine längere PIN, wenn es darauf ankommt, und ändere sie für jede Sitzung.

## Die Daten deiner Angemeldeten

Du bist dafür verantwortlich, wie du die heruntergeladene Liste verwendest. Schreibe den Leuten nur zu dem, wofür sie sich angemeldet haben, und lösche Kopien, die du nicht mehr brauchst. Im kostenlosen Tarif werden ein Webinar und seine Anmeldungen 30 Tage nach dem Schließen gelöscht; wenn du es in der Cloud speicherst, bleiben sie erhalten, bis du es schließt.

## Dein Konto

Zum Veranstalten wird deine Universal ID verwendet, dasselbe Konto wie in allen UNI·SIM-Apps. Deine E-Mail-Adresse wird mit einem Einmalcode bestätigt, bevor du live gehen kannst.`,
  },
]

export default articles
