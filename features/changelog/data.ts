export type ChangelogCategory = "feature" | "api" | "fix" | "improvement";

export interface ChangelogEntry {
  category: ChangelogCategory;
  date: string;
  highlights?: string[];
  summary: string;
  title: string;
}

const changelogData: Record<string, ChangelogEntry[]> = {
  sk: [
    {
      date: "2026-12-14",
      category: "feature",
      title: "Faktúra s QR platbou",
      summary:
        "Prepnite na QR kód + faktúra a stiahnite PDF faktúru s QR kódom na úhradu. Pre dodávateľov zo Slovenska a Česka, ktorí nie sú platiteľmi DPH.",
      highlights: [
        "Formát QR podľa krajiny odberateľa: PAY by square, SPAYD alebo EPC QR",
        "Údaje dodávateľa si prehliadač zapamätá a číslo ďalšej faktúry navrhne sám",
        "Vystavené faktúry nájdete v histórii a stiahnete znova",
      ],
    },
    {
      date: "2026-12-14",
      category: "improvement",
      title: "QR kód sa tvorí pri písaní",
      summary:
        "Tlačidlo Vygenerovať už nie je: QR kód sa ukáže, hneď ako sú údaje platné. Formát sa vyberie podľa IBAN, rozpísaný formulár sa ukladá priebežne a Ctrl+Z vráti zmenu.",
    },
    {
      date: "2026-12-14",
      category: "feature",
      title: "História na celú stránku a záloha do súboru",
      summary:
        "Na stránke História hľadáte, filtrujete, pripínate a exportujete platby a faktúry do CSV. Zálohu histórie, faktúr a dizajnov uložíte do súboru a načítate v inom prehliadači alebo zariadení.",
    },
    {
      date: "2026-12-14",
      category: "feature",
      title: "Funguje aj bez internetu",
      summary:
        "Generátor, Štúdio, Hromadné, História a Čítačka sa po prvej návšteve otvoria aj offline. Údaje zostávajú len vo vašom prehliadači.",
    },
    {
      date: "2026-11-25",
      category: "feature",
      title: "Trvalý príkaz v PAY by square",
      summary:
        "V menu Polia zapnite Trvalý príkaz a nastavte periodicitu, deň platby a dátum poslednej platby. Dátum splatnosti sa stane dátumom prvej platby. SPAYD a EPC QR trvalý príkaz nepodporujú.",
    },
    {
      date: "2026-10-21",
      category: "feature",
      title: "Export do SVG a PDF na tlač",
      summary:
        "Vedľa tlačidla Stiahnuť je menu s ďalšími formátmi. SVG je vektor pre grafikov a tlačiarne, PDF je strana A4 s QR kódom a údajmi platby.",
    },
    {
      date: "2026-10-01",
      category: "feature",
      title: "Voliteľné polia platby",
      summary: "V menu Polia si zapnete ďalšie údaje podľa formátu.",
      highlights: [
        "PAY by square: dátum splatnosti, číslo faktúry, BIC",
        "SPAYD: dátum splatnosti, BIC, referencia, okamžitá platba",
        "EPC QR: účel platby",
      ],
    },
    {
      date: "2026-10-01",
      category: "improvement",
      title: "Meno príjemcu je pri PAY by square povinné",
      summary:
        "Banky od októbra 2025 overujú, či meno príjemcu sedí s IBAN-om. Zadajte presné meno majiteľa účtu.",
    },
    {
      date: "2026-10-01",
      category: "feature",
      title: "Návody a časté otázky",
      summary:
        "Nová stránka Návody, sprievodca tvorbou QR kódu a stránka o SEPA QR. Časté otázky sú teraz priamo na hlavnej stránke.",
    },
    {
      date: "2026-10-01",
      category: "api",
      title: "API: nové polia a upozornenia",
      summary:
        "API prijíma voliteľné polia platby a upozorní, keď chýba meno príjemcu.",
      highlights: [
        "bic, paymentDueDate, invoiceId, spaydReference, purposeCode, instantPayment",
        "warnings v odpovedi, keď PAY by square nemá meno príjemcu",
        "API je opäť dostupné pre skripty a servery",
      ],
    },
    {
      date: "2026-10-01",
      category: "improvement",
      title: "Rýchlejšie stránky a jazyk podľa krajiny",
      summary:
        "Stránky sa načítavajú rýchlejšie. Návštevníci zo Slovenska a Česka dostanú svoj jazyk automaticky.",
    },
    {
      date: "2026-10-01",
      category: "feature",
      title: "Počítadlo a návrhy na vylepšenie",
      summary:
        "Na hlavnej stránke vidíte, koľko QR kódov sa už vygenerovalo. K návrhu na vylepšenie môžete pridať e-mail, ak chcete odpoveď.",
    },
    {
      date: "2026-05-26",
      category: "improvement",
      title: "Drobné úpravy dizajnu a opravy",
      summary:
        "Vizuálne vylepšenia formulára, náhľadu a editora QR kódu plus pár drobných opráv.",
    },
    {
      date: "2026-04-30",
      category: "api",
      title: "Štýlovanie QR kódu cez API",
      summary:
        "REST API teraz prijíma vlastné farby, okraj a úroveň korekcie chýb pri generovaní QR kódu.",
      highlights: [
        "darkColor / lightColor (#RRGGBB alebo #RRGGBBAA, vrátane priehľadnosti)",
        "margin 0-10 (šírka tichej zóny)",
        "errorCorrectionLevel L | M | Q | H",
      ],
    },
    {
      date: "2026-04-30",
      category: "feature",
      title: "Výber veľkosti pri sťahovaní",
      summary:
        "Pri sťahovaní, kopírovaní a zdieľaní QR kódu si zvolíte veľkosť 128, 256, 512 alebo 1024 px.",
    },
    {
      date: "2026-04-30",
      category: "improvement",
      title: "Jemnejšia animácia a hmatová odozva",
      summary:
        "Pridali sme zladený systém pohybu naprieč tlačidlami, dialógmi a ovládacími prvkami pre prirodzenejší pocit z aplikácie.",
    },
    {
      date: "2026-04-30",
      category: "feature",
      title: "Kontrola čitateľnosti v reálnom čase",
      summary:
        "Customizer upozorní, keď je logo príliš veľké alebo kontrast nedostatočný, takže QR kód zostane skenovateľný.",
    },
    {
      date: "2026-04-29",
      category: "feature",
      title: "QR Studio - pokročilý editor",
      summary:
        "Nová stránka /studio s živým náhľadom, samostatnou plochou pre dizajn a šablónami zdieľanými s domovským customizerom.",
    },
    {
      date: "2026-04-11",
      category: "feature",
      title: "SPAYD v hromadnom generovaní",
      summary:
        "Hromadné generovanie z CSV teraz podporuje aj český formát SPAYD popri PAY by square a EPC QR.",
    },
    {
      date: "2026-04-08",
      category: "improvement",
      title: "Voliteľná suma a oznamovací banner",
      summary:
        "Suma na hlavnej stránke je voliteľná. Pridali sme oznamovací banner pre informácie o novinkách a niekoľko UX zlepšení.",
    },
    {
      date: "2026-03-21",
      category: "improvement",
      title: "Animácia načítavania v štýle Game of Life",
      summary:
        "Nahradili sme štandardný spinner subtílnou animáciou Conwayho Hry života, ktorá sa hodí k pixel-art estetike aplikácie.",
    },
    {
      date: "2026-03-11",
      category: "api",
      title: "Verejné REST API a stránka /docs",
      summary:
        "Spustili sme verejné REST API pre generovanie QR kódov spolu so stránkou s dokumentáciou, formulárom Try it a príkladmi v 5 jazykoch.",
    },
    {
      date: "2026-03-11",
      category: "feature",
      title: "Podpora SPAYD (QR Platba CZ)",
      summary:
        "Pridali sme podporu pre český štandard SPAYD, takže môžete generovať QR platby pre všetky české banky.",
    },
    {
      date: "2026-03-09",
      category: "feature",
      title: "Štýly bodov a text v strede QR kódu",
      summary:
        "Customizer dostal štýly bodov (štvorce, zaoblené, bodky, elegantné) a možnosť pridať text alebo logo do stredu QR kódu.",
    },
    {
      date: "2026-02-25",
      category: "feature",
      title: "Výber meny EUR / CZK",
      summary:
        "PAY by square aj SPAYD podporujú prepínanie medzi EUR a CZK pre cezhraničné platby.",
    },
    {
      date: "2026-02-25",
      category: "api",
      title: "WebMCP a llms.txt pre AI agentov",
      summary:
        "AI agenti vo vašom prehliadači môžu generovať QR kódy priamo cez W3C Web Model Context API. Pridali sme llms.txt pre lepšie objavovanie AI nástrojmi.",
    },
  ],
  en: [
    {
      date: "2026-12-14",
      category: "feature",
      title: "Invoices with a QR payment",
      summary:
        "Switch to QR code + invoice and download a PDF invoice with a QR code to pay it. For suppliers in Slovakia and Czechia who are not VAT payers.",
      highlights: [
        "QR format by the customer's country: PAY by square, SPAYD or EPC QR",
        "Your supplier details stay in the browser and the next invoice number is suggested",
        "Issued invoices stay in history to download again",
      ],
    },
    {
      date: "2026-12-14",
      category: "improvement",
      title: "The QR code appears as you type",
      summary:
        "The Generate button is gone: the QR code shows as soon as the details are valid. The format follows the IBAN, the form is saved as you type and Ctrl+Z undoes a change.",
    },
    {
      date: "2026-12-14",
      category: "feature",
      title: "Full-page history and a backup file",
      summary:
        "On the History page you search, filter, pin and export payments and invoices to CSV. Save history, invoices and designs to a backup file and load it in another browser or device.",
    },
    {
      date: "2026-12-14",
      category: "feature",
      title: "Works offline",
      summary:
        "The generator, Studio, Bulk, History and Reader open offline after your first visit. Your data stays in your browser only.",
    },
    {
      date: "2026-11-25",
      category: "feature",
      title: "Standing orders in PAY by square",
      summary:
        "Turn on Standing order in the Fields menu and set the frequency, payment day and last payment date. The due date becomes the first payment date. SPAYD and EPC QR have no standing orders.",
    },
    {
      date: "2026-10-21",
      category: "feature",
      title: "Export to SVG and print PDF",
      summary:
        "The menu next to Download offers more formats. SVG is a vector file for designers and print shops, PDF is an A4 page with the QR code and payment details.",
    },
    {
      date: "2026-10-01",
      category: "feature",
      title: "Optional payment fields",
      summary: "Turn on extra fields per format in the Fields menu.",
      highlights: [
        "PAY by square: due date, invoice number, BIC",
        "SPAYD: due date, BIC, reference, instant payment",
        "EPC QR: purpose code",
      ],
    },
    {
      date: "2026-10-01",
      category: "improvement",
      title: "Recipient name is required for PAY by square",
      summary:
        "Since October 2025 banks check that the recipient name matches the IBAN. Enter the exact account holder name.",
    },
    {
      date: "2026-10-01",
      category: "feature",
      title: "Guides and FAQ",
      summary:
        "New Guides page, a step-by-step guide to creating a QR code and a page about SEPA QR. The FAQ now sits on the homepage.",
    },
    {
      date: "2026-10-01",
      category: "api",
      title: "API: new fields and warnings",
      summary:
        "The API accepts the optional payment fields and warns when the recipient name is missing.",
      highlights: [
        "bic, paymentDueDate, invoiceId, spaydReference, purposeCode, instantPayment",
        "warnings in the response when a PAY by square code has no recipient name",
        "The API is reachable from scripts and servers again",
      ],
    },
    {
      date: "2026-10-01",
      category: "improvement",
      title: "Faster pages and language by country",
      summary:
        "Pages load faster. Visitors from Slovakia and Czechia get their language automatically.",
    },
    {
      date: "2026-10-01",
      category: "feature",
      title: "Usage counter and feature requests",
      summary:
        "The homepage shows how many QR codes have been generated. You can add an email to a feature request if you want a reply.",
    },
    {
      date: "2026-05-26",
      category: "improvement",
      title: "Small design updates and fixes",
      summary:
        "Visual polish across the form, preview, and QR editor, plus a few small fixes.",
    },
    {
      date: "2026-04-30",
      category: "api",
      title: "QR styling via API",
      summary:
        "The REST API now accepts custom colors, margin, and error correction level when generating a QR code.",
      highlights: [
        "darkColor / lightColor (#RRGGBB or #RRGGBBAA, transparency supported)",
        "margin 0-10 (quiet zone width)",
        "errorCorrectionLevel L | M | Q | H",
      ],
    },
    {
      date: "2026-04-30",
      category: "feature",
      title: "Download size picker",
      summary:
        "Choose 128, 256, 512, or 1024 px when downloading, copying, or sharing the QR code.",
    },
    {
      date: "2026-04-30",
      category: "improvement",
      title: "Refined motion and tactile feedback",
      summary:
        "A unified motion system across buttons, dialogs, and controls makes the app feel more responsive.",
    },
    {
      date: "2026-04-30",
      category: "feature",
      title: "Live scannability guardrails",
      summary:
        "The customizer warns when the logo is too large or contrast is too low, so the QR code stays scannable.",
    },
    {
      date: "2026-04-29",
      category: "feature",
      title: "QR Studio - advanced editor",
      summary:
        "A new /studio page with a live preview, dedicated design canvas, and templates shared with the home customizer.",
    },
    {
      date: "2026-04-11",
      category: "feature",
      title: "SPAYD in bulk generation",
      summary:
        "Bulk CSV generation now supports SPAYD (Czech format) alongside PAY by square and EPC QR.",
    },
    {
      date: "2026-04-08",
      category: "improvement",
      title: "Optional amount and announcement banner",
      summary:
        "The amount on the home form is now optional. We also added an announcement banner for release news and several UX improvements.",
    },
    {
      date: "2026-03-21",
      category: "improvement",
      title: "Game of Life loading animation",
      summary:
        "Replaced the default spinner with a subtle Conway's Game of Life animation that fits the app's pixel-art aesthetic.",
    },
    {
      date: "2026-03-11",
      category: "api",
      title: "Public REST API and /docs page",
      summary:
        "We launched the public QR generation REST API along with a documentation page featuring a Try it form and code samples in 5 languages.",
    },
    {
      date: "2026-03-11",
      category: "feature",
      title: "SPAYD (Czech QR Platba) support",
      summary:
        "Added support for the Czech SPAYD standard, so you can generate payment QR codes for all Czech banks.",
    },
    {
      date: "2026-03-09",
      category: "feature",
      title: "Dot styles and center text",
      summary:
        "The customizer gained dot styles (square, rounded, dots, classy) and the option to place text or a logo in the center of the QR code.",
    },
    {
      date: "2026-02-25",
      category: "feature",
      title: "EUR / CZK currency picker",
      summary:
        "PAY by square and SPAYD both support switching between EUR and CZK for cross-border payments.",
    },
    {
      date: "2026-02-25",
      category: "api",
      title: "WebMCP and llms.txt for AI agents",
      summary:
        "In-browser AI agents can generate QR codes directly via the W3C Web Model Context API. We added llms.txt for better discovery by AI tools.",
    },
  ],
  cs: [
    {
      date: "2026-12-14",
      category: "feature",
      title: "Faktura s QR platbou",
      summary:
        "Přepněte na QR kód + faktura a stáhněte PDF fakturu s QR kódem k úhradě. Pro dodavatele ze Slovenska a Česka, kteří nejsou plátci DPH.",
      highlights: [
        "Formát QR podle země odběratele: PAY by square, SPAYD nebo EPC QR",
        "Údaje dodavatele si prohlížeč zapamatuje a číslo další faktury navrhne sám",
        "Vystavené faktury najdete v historii a stáhnete znovu",
      ],
    },
    {
      date: "2026-12-14",
      category: "improvement",
      title: "QR kód se tvoří při psaní",
      summary:
        "Tlačítko Vygenerovat už není: QR kód se ukáže, jakmile jsou údaje platné. Formát se vybere podle IBAN, rozepsaný formulář se ukládá průběžně a Ctrl+Z vrátí změnu.",
    },
    {
      date: "2026-12-14",
      category: "feature",
      title: "Historie na celou stránku a záloha do souboru",
      summary:
        "Na stránce Historie hledáte, filtrujete, připínáte a exportujete platby a faktury do CSV. Zálohu historie, faktur a designů uložíte do souboru a načtete v jiném prohlížeči nebo zařízení.",
    },
    {
      date: "2026-12-14",
      category: "feature",
      title: "Funguje i bez internetu",
      summary:
        "Generátor, Studio, Hromadné, Historie a Čtečka se po první návštěvě otevřou i offline. Údaje zůstávají jen ve vašem prohlížeči.",
    },
    {
      date: "2026-11-25",
      category: "feature",
      title: "Trvalý příkaz v PAY by square",
      summary:
        "V menu Pole zapněte Trvalý příkaz a nastavte periodicitu, den platby a datum poslední platby. Datum splatnosti se stane datem první platby. SPAYD a EPC QR trvalý příkaz nepodporují.",
    },
    {
      date: "2026-10-21",
      category: "feature",
      title: "Export do SVG a PDF k tisku",
      summary:
        "Vedle tlačítka Stáhnout je menu s dalšími formáty. SVG je vektor pro grafiky a tiskárny, PDF je strana A4 s QR kódem a údaji platby.",
    },
    {
      date: "2026-10-01",
      category: "feature",
      title: "Volitelná pole platby",
      summary: "V menu Pole si zapnete další údaje podle formátu.",
      highlights: [
        "PAY by square: datum splatnosti, číslo faktury, BIC",
        "SPAYD: datum splatnosti, BIC, reference, okamžitá platba",
        "EPC QR: účel platby",
      ],
    },
    {
      date: "2026-10-01",
      category: "improvement",
      title: "Jméno příjemce je u PAY by square povinné",
      summary:
        "Banky od října 2025 ověřují, zda jméno příjemce odpovídá IBANu. Zadejte přesné jméno majitele účtu.",
    },
    {
      date: "2026-10-01",
      category: "feature",
      title: "Návody a časté otázky",
      summary:
        "Nová stránka Návody, průvodce tvorbou QR kódu a stránka o SEPA QR. Časté otázky jsou nyní přímo na hlavní stránce.",
    },
    {
      date: "2026-10-01",
      category: "api",
      title: "API: nová pole a upozornění",
      summary:
        "API přijímá volitelná pole platby a upozorní, když chybí jméno příjemce.",
      highlights: [
        "bic, paymentDueDate, invoiceId, spaydReference, purposeCode, instantPayment",
        "warnings v odpovědi, když PAY by square nemá jméno příjemce",
        "API je opět dostupné pro skripty a servery",
      ],
    },
    {
      date: "2026-10-01",
      category: "improvement",
      title: "Rychlejší stránky a jazyk podle země",
      summary:
        "Stránky se načítají rychleji. Návštěvníci ze Slovenska a Česka dostanou svůj jazyk automaticky.",
    },
    {
      date: "2026-10-01",
      category: "feature",
      title: "Počítadlo a návrhy na vylepšení",
      summary:
        "Na hlavní stránce vidíte, kolik QR kódů se už vygenerovalo. K návrhu na vylepšení můžete přidat e-mail, pokud chcete odpověď.",
    },
    {
      date: "2026-05-26",
      category: "improvement",
      title: "Drobné úpravy designu a opravy",
      summary:
        "Vizuální vylepšení formuláře, náhledu a editoru QR kódu plus pár drobných oprav.",
    },
    {
      date: "2026-04-30",
      category: "api",
      title: "Stylování QR kódu přes API",
      summary:
        "REST API nyní přijímá vlastní barvy, okraj a úroveň korekce chyb při generování QR kódu.",
      highlights: [
        "darkColor / lightColor (#RRGGBB nebo #RRGGBBAA, včetně průhlednosti)",
        "margin 0-10 (šířka tiché zóny)",
        "errorCorrectionLevel L | M | Q | H",
      ],
    },
    {
      date: "2026-04-30",
      category: "feature",
      title: "Výběr velikosti při stahování",
      summary:
        "Při stahování, kopírování a sdílení QR kódu si zvolíte velikost 128, 256, 512 nebo 1024 px.",
    },
    {
      date: "2026-04-30",
      category: "improvement",
      title: "Jemnější animace a hmatová odezva",
      summary:
        "Sjednotili jsme systém pohybu napříč tlačítky, dialogy a ovládacími prvky pro přirozenější pocit z aplikace.",
    },
    {
      date: "2026-04-30",
      category: "feature",
      title: "Kontrola čitelnosti v reálném čase",
      summary:
        "Customizer upozorní, když je logo příliš velké nebo kontrast nízký, aby QR kód zůstal skenovatelný.",
    },
    {
      date: "2026-04-29",
      category: "feature",
      title: "QR Studio - pokročilý editor",
      summary:
        "Nová stránka /studio s živým náhledem, samostatným plátnem pro design a šablonami sdílenými s domácím customizerem.",
    },
    {
      date: "2026-04-11",
      category: "feature",
      title: "SPAYD v hromadném generování",
      summary:
        "Hromadné generování z CSV nyní podporuje i český formát SPAYD vedle PAY by square a EPC QR.",
    },
    {
      date: "2026-04-08",
      category: "improvement",
      title: "Volitelná částka a oznamovací banner",
      summary:
        "Částka na domovské stránce je volitelná. Přidali jsme oznamovací banner pro informace o novinkách a několik UX vylepšení.",
    },
    {
      date: "2026-03-21",
      category: "improvement",
      title: "Animace načítání ve stylu Game of Life",
      summary:
        "Nahradili jsme výchozí spinner jemnou animací Conwayovy Hry života, která zapadá do pixel-art estetiky aplikace.",
    },
    {
      date: "2026-03-11",
      category: "api",
      title: "Veřejné REST API a stránka /docs",
      summary:
        "Spustili jsme veřejné REST API pro generování QR kódů spolu se stránkou s dokumentací, formulářem Try it a příklady v 5 jazycích.",
    },
    {
      date: "2026-03-11",
      category: "feature",
      title: "Podpora SPAYD (QR Platba CZ)",
      summary:
        "Přidali jsme podporu českého standardu SPAYD, takže můžete generovat QR platby pro všechny české banky.",
    },
    {
      date: "2026-03-09",
      category: "feature",
      title: "Styly bodů a text uprostřed QR kódu",
      summary:
        "Customizer získal styly bodů (čtverce, zaoblené, tečky, elegantní) a možnost přidat text nebo logo do středu QR kódu.",
    },
    {
      date: "2026-02-25",
      category: "feature",
      title: "Výběr měny EUR / CZK",
      summary:
        "PAY by square i SPAYD podporují přepínání mezi EUR a CZK pro přeshraniční platby.",
    },
    {
      date: "2026-02-25",
      category: "api",
      title: "WebMCP a llms.txt pro AI agenty",
      summary:
        "AI agenti ve vašem prohlížeči mohou generovat QR kódy přímo přes W3C Web Model Context API. Přidali jsme llms.txt pro lepší objevování AI nástroji.",
    },
  ],
};

export function getChangelogData(locale: string): ChangelogEntry[] {
  return changelogData[locale] ?? changelogData.sk;
}

export function getLatestChangelogDate(locale = "sk"): string {
  const [first] = getChangelogData(locale);
  if (!first) {
    throw new Error(`Changelog has no entries for locale: ${locale}`);
  }
  return first.date;
}
