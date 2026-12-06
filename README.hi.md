# Moshi

**[SSHX](https://sshx.io) सेशन के लिए SSH क्लाइंट** — आप सेशन का URL देते हैं और Moshi कनेक्ट होकर असली कमांड चलाता है, सीधे आपके टर्मिनल से।

SSHX एक कोलैबोरेटिव वेब टर्मिनल है, जिसमें एंड-टू-एंड एन्क्रिप्शन है। Moshi वेब व्यूअर के समान प्रोटोकॉल (WebSocket + CBOR, Argon2id + AES-CTR) लागू करता है, लेकिन कमांड लाइन पर: ब्राउज़र खोलने की जगह आप सेशन को ऑटोमेट करते हैं।

- **भाषाएँ / Languages / Idiomas:** [Português](README.md) · [English](README.en.md) · [हिन्दी](README.hi.md)

---

## विषय-सूची

- [इंस्टॉलेशन](#इंस्टॉलेशन)
  - [Linux, macOS और Termux (एक लाइन)](#linux-macos-और-termux-एक-लाइन)
  - [Windows (PowerShell)](#windows-powershell)
  - [मैन्युअल इंस्टॉलेशन](#मैन्युअल-इंस्टॉलेशन)
- [उपयोग](#उपयोग)
- [ऑपरेटिंग मोड](#ऑपरेटिंग-मोड)
- [उदाहरण](#उदाहरण)
- [विकल्प](#विकल्प)
- [एग्ज़िट कोड](#एग्ज़िट-कोड)
- [यह कैसे काम करता है](#यह-कैसे-काम-करता-है)
- [अनुमतियाँ: रीड बनाम राइट](#अनुमतियाँ-रीड-बनाम-राइट)
- [प्लेटफ़ॉर्म नोट्स](#प्लेटफ़ॉर्म-नोट्स)
- [समस्या निवारण](#समस्या-निवारण)
- [अनइंस्टॉल](#अनइंस्टॉल)
- [डेवलपमेंट](#डेवलपमेंट)
- [प्रोजेक्ट संरचना](#प्रोजेक्ट-संरचना)
- [सुरक्षा और ज़िम्मेदार उपयोग](#सुरक्षा-और-ज़िम्मेदार-उपयोग)
- [लाइसेंस](#लाइसेंस)

---

## इंस्टॉलेशन

### Linux, macOS और Termux (एक लाइन)

```sh
curl -fsSL https://raw.githubusercontent.com/eagstu/moshi/main/install.sh | sh
```

`curl` नहीं है? `wget` इस्तेमाल करें:

```sh
wget -qO- https://raw.githubusercontent.com/eagstu/moshi/main/install.sh | sh
```

या डाउनलोड करके चलाएँ:

```sh
curl -fsSL -o install.sh https://raw.githubusercontent.com/eagstu/moshi/main/install.sh
sh install.sh
```

इंस्टॉलर:

1. Node.js जाँचता है (वर्ज़न 18 या उससे ऊपर)। न होने पर लाल एरर दिखाकर बाहर हो जाता है।
2. नवीनतम वर्ज़न का कोड सीधे GitHub से डाउनलोड करता है (tarball)।
3. `npm install --omit=dev` से डिपेंडेंसीज़ इंस्टॉल करता है (कोई नेटिव बिल्ड नहीं)।
4. आपके `PATH` की किसी डायरेक्टरी में ग्लोबल `moshi` कमांड (symlink) बनाता है।
5. `moshi --help` चलाकर इंस्टॉलेशन सत्यापित करता है।

यह **Ubuntu, Debian, Alpine Linux, Termux (Android), macOS** और हर उस Unix पर चलता है जिसमें `sh` है।

### Windows (PowerShell)

```powershell
irm https://raw.githubusercontent.com/eagstu/moshi/main/install.ps1 | iex
```

या डाउनलोड करके चलाएँ:

```powershell
Invoke-WebRequest -UseBasicParsing https://raw.githubusercontent.com/eagstu/moshi/main/install.ps1 -OutFile install.ps1
powershell -ExecutionPolicy Bypass -File install.ps1
```

Windows इंस्टॉलर `%USERPROFILE%\.moshi` में इंस्टॉल करता है, `moshi.cmd` शिम बनाता है और उसे यूज़र `PATH` में जोड़ता है। इंस्टॉल के बाद नया टर्मिनल खोलें।

### मैन्युअल इंस्टॉलेशन

आवश्यकताएँ: [Node.js](https://nodejs.org) 18+।

```sh
git clone https://github.com/eagstu/moshi.git
cd moshi
npm install --omit=dev
node bin/moshi.js --help
```

ग्लोबल `moshi` कमांड के लिए, `PATH` की किसी डायरेक्टरी में symlink बनाएँ:

```sh
ln -s "$PWD/bin/moshi.js" /usr/local/bin/moshi   # Linux/macOS (sudo के साथ)
ln -s "$PWD/bin/moshi.js" "$PREFIX/bin/moshi"    # Termux
```

---

## उपयोग

```
moshi <url> [कमांड] [विकल्प]
```

URL वही है जो आप ब्राउज़र में खोलते हैं, जिसमें `#` के बाद एन्क्रिप्शन की होती है:

```
https://sshx.io/s/XXXXXXXXX#KEY
```

अगर सेशन राइट पासवर्ड के साथ बनाया गया था, तो:

```
https://sshx.io/s/XXXXXXXXX#KEY,writePassword
```

## ऑपरेटिंग मोड

| मोड | तरीका | क्या करता है |
|---|---|---|
| **Exec** | `moshi <url> "कमांड"` | कमांड चलाता है, आउटपुट दिखाता है और कमांड के एग्ज़िट कोड के साथ बाहर होता है। |
| **Attach** | `moshi <url>` (बिना कमांड) | इंटरैक्टिव टर्मिनल सेशन, असली SSH की तरह। `Ctrl+]` से बाहर। |
| **REPL** | `moshi --repl <url>` | **उसी कनेक्शन** पर कई कमांड, एक लाइन में एक — हर कमांड पर दोबारा कनेक्ट नहीं। `exit` या Ctrl+D से बाहर। |
| **List** | `moshi --list <url>` | प्रतिभागी, खुली शेल्स और राइट एक्सेस दिखाता है। |
| **Script** | `moshi --script <url>` | सिर्फ़ रॉ कमांड आउटपुट दिखाता है, बिना फ्रेम — पाइप के लिए बेहतरीन। |

## उदाहरण

कमांड चलाकर बाहर निकलें:

```sh
moshi "https://sshx.io/s/uKi8o30QrW#KEY" "uname -a"
```

रिमोट कमांड का एग्ज़िट कोड पाएँ:

```sh
moshi "https://sshx.io/s/…#KEY" "grep root /etc/passwd"
echo $?   # मिला तो 0, नहीं तो 1
```

चलाने से पहले नया साफ़ टर्मिनल बनाएँ (मौजूदा स्क्रीन का बैकलॉग नज़रअंदाज़ करता है):

```sh
moshi --new "https://sshx.io/s/…#KEY" "df -h"
```

स्क्रिप्ट में जोड़ें:

```sh
moshi --script "$URL" "nginx -t" && moshi --script "$URL" "systemctl reload nginx"
```

इंटरैक्टिव सेशन:

```sh
moshi "https://sshx.io/s/…#KEY"
```

हर बार कनेक्ट किए बिना कई कमांड (REPL):

```sh
moshi --repl "https://sshx.io/s/…#KEY,password"
# moshi> uname -a
# Linux srv-…
# moshi> df -h
# moshi> exit
```

सेशन की जाँच करें:

```sh
moshi --list "https://sshx.io/s/…#KEY"
```

## विकल्प

| विकल्प | विवरण |
|---|---|
| `<url>` | SSHX सेशन URL (ज़रूरी, पोज़िशनल)। |
| `[कमांड]` | चलाने के लिए कमांड। बिना कमांड, attach मोड में जाता है। |
| `--new` | कमांड चलाने से पहले नया साफ़ टर्मिनल बनाता है। |
| `--repl` | परसिस्टेंट REPL: एक बार कनेक्ट होकर उसी कनेक्शन पर कई कमांड चलाता है। |
| `--script` | रॉ आउटपुट, बिना फ्रेम (पाइपलाइन के लिए)। |
| `--list` | कुछ चलाए बिना सेशन के यूज़र और शेल्स दिखाता है। |
| `--timeout <ms>` | प्रति-कमांड टाइमआउट मिलीसेकंड में (डिफ़ॉल्ट: 30000)। |
| `--name <नाम>` | दूसरे यूज़र्स को दिखने वाला प्रतिभागी नाम। |
| `--echo` | चलाई गई कमांड को आउटपुट में दोहराता है। |
| `--help` | मदद। |

## एग्ज़िट कोड

| कोड | मतलब |
|---|---|
| `0` | कमांड चला और सफलतापूर्वक बाहर निकला। |
| `1`–`255` | रिमोट कमांड का अपना एग्ज़िट कोड। |
| `2` | Moshi एरर: अमान्य URL, गलत की, टाइमआउट, राइट एक्सेस नहीं, नेटवर्क। |

इसका मतलब है कि आप Moshi को सीधे `if`, `&&` और पाइपलाइन में इस्तेमाल कर सकते हैं।

## यह कैसे काम करता है

Moshi SSHX वेब व्यूअर के समान प्रोटोकॉल बोलता है:

1. **URL पार्सिंग** — होस्ट, सेशन id और की निकालता है (`#` फ्रैगमेंट से बनी की कभी आपके क्लाइंट से सर्वर तक नहीं जाती)।
2. **की डेरिवेशन** — Argon2id (19 MiB मेमोरी, 2 इटरेशन, पैरेललिज़्म 1, 16-बाइट हैश) की को AES-128 की में बदलता है।
3. **WebSocket + CBOR** — `wss://host/api/s/<id>` से कनेक्ट होकर बाइनरी CBOR मैसेज आदान-प्रदान करता है: `hello`, `authenticate`, `users`, `shells`, `create`, `subscribe`, `data`, आदि।
4. **स्ट्रीम एन्क्रिप्शन** — टर्मिनल का आउटपुट और इनपुट AES-CTR से एन्क्रिप्ट होते हैं, जिसका IV स्ट्रीम id (`0x100000000 | sid` आउटपुट के लिए, `0x200000000 | sid` इनपुट के लिए) और बाइट ऑफ़सेट से बनता है।
5. **एक्ज़ीक्यूशन** — कमांड को `( … )` ब्लॉक में लपेटा जाता है, जिसके बाद शेल `__MOSHI_DONE_<code>__` मार्कर इको करती है; Moshi स्ट्रीम को मार्कर तक पढ़ता है ताकि सटीक पता चले कि कमांड कब खत्म हुई और किस कोड के साथ।

पूरी क्रिप्टोग्राफी लोकल होती है; SSHX सर्वर को सिर्फ़ एन्क्रिप्टेड बाइट्स दिखते हैं। डिपेंडेंसीज़ (`ws`, `cbor-x`, `hash-wasm`) शुद्ध JS/WASM हैं — कोई नेटिव कंपाइलेशन नहीं।

## अनुमतियाँ: रीड बनाम राइट

- `#key` फ्रैगमेंट **वाला** SSHX URL रीड एक्सेस और डिफ़ॉल्ट रूप से राइट एक्सेस देता है: टर्मिनल बना सकते हैं और कमांड टाइप कर सकते हैं।
- अगर सेशन के मालिक ने राइट पासवर्ड चालू किया है, तो URL का फ़ॉर्मैट `#key,writePassword` होना चाहिए। पासवर्ड के बिना Moshi पढ़ सकता है, लेकिन सर्वर `create` और `data` अस्वीकार कर देता है (`read-only session`)।
- Moshi कभी भी उन टर्मिनलों को बदलता या डिलीट नहीं करता जो उसने नहीं बनाए (सिवाय सामान्य राइट फ़्लो के जो आपने माँगा)।

## प्लेटफ़ॉर्म नोट्स

| प्लेटफ़ॉर्म | नोट्स |
|---|---|
| **Ubuntu / Debian** | `apt install nodejs npm` से Node इंस्टॉल करें (18+ के लिए NodeSource)। `curl` के साथ स्टैंडर्ड इंस्टॉलर। |
| **Alpine Linux** | `apk add nodejs npm` और ज़रूरत हो तो `apk add curl`। सब कुछ JS/WASM है, `musl`/`glibc` की समस्या नहीं, `python`/`gcc` की ज़रूरत नहीं। |
| **Termux (Android)** | `pkg install nodejs` और `pkg install curl`। इंस्टॉलर `$TERMUX_PREFIX` पहचानता है और `$PREFIX/bin` में symlink बनाता है। कोई नेटिव कंपाइलेशन नहीं, इसलिए `build-essential` की ज़रूरत नहीं। |
| **Windows** | PowerShell 5.1+ (Windows 10/11 पर डिफ़ॉल्ट)। Windows के लिए Node 18+। शिम यूज़र `PATH` पर `moshi.cmd` है। |
| **macOS** | [Homebrew](https://brew.sh) (`brew install node`) या ऑफ़िशियल इंस्टॉलर से Node इंस्टॉल करें। `curl` इंस्टॉलर सीधे काम करता है। |

## समस्या निवारण

| समस्या | कारण और समाधान |
|---|---|
| `invalid encryption key` | `#` के बाद वाला हिस्सा गलत या अधूरा है। पूरी URL कॉपी करें, फ्रैगमेंट समेत। |
| `read-only session` | सेशन को राइट पासवर्ड चाहिए। URL में `#key,password` इस्तेमाल करें। |
| `timeout` पार | कमांड को लिमिट से ज़्यादा समय लगा। `--timeout 120000` से बढ़ाएँ। |
| exec में पुराना आउटपुट | v0.02 में ठीक (nonce मार्कर)। Moshi अपडेट करें; स्क्रीन पर बहुत इतिहास हो तो `--new` साफ़ टर्मिनल खोलता है। |
| `moshi: command not found` | symlink की डायरेक्टरी `PATH` में नहीं है। इंस्टॉलर की चेतावनी देखें या मैन्युअल इंस्टॉल दोहराएँ। |
| इंस्टॉलर 404 देता है | `raw.githubusercontent.com` की URL और अपना कनेक्शन जाँचें। |
| `Node.js >= 18 is required` | [nodejs.org](https://nodejs.org) या अपने डिस्ट्रो के पैकेज मैनेजर से Node अपडेट करें। |
| नेटवर्क एरर / ECONNREFUSED | होस्ट, प्रॉक्सी या फ़ायरवॉल `wss://` ब्लॉक कर रहा है। उसी नेटवर्क पर ब्राउज़र में सेशन खोलकर देखें। |

## अनइंस्टॉल

```sh
rm -rf "$HOME/.moshi"
rm -f "$(command -v moshi)"        # Linux/macOS/Termux
```

Windows पर:

```powershell
Remove-Item -Recurse -Force "$env:USERPROFILE\.moshi"
```

और चाहें तो यूज़र `PATH` से `%USERPROFILE%\.moshi\bin` एंट्री हटा दें।

## डेवलपमेंट

```sh
git clone https://github.com/eagstu/moshi.git
cd moshi
npm install
npm test
```

टेस्ट Node के नेटिव रनर (`node --test`) से चलते हैं और लोकल **मॉक SSHX सर्वर** (लूपबैक) चलाते हैं जो उसी क्रिप्टोग्राफी के साथ असली प्रोटोकॉल बोलता है: 8 क्रिप्टो टेस्ट + 9 इंटीग्रेशन टेस्ट।

हर वर्ज़न के बदलाव [CHANGELOG.md](CHANGELOG.md) में दर्ज हैं।

## प्रोजेक्ट संरचना

```
moshi/
├── bin/
│   └── moshi.js          CLI
├── lib/
│   ├── crypto.js         Argon2id + AES-CTR (इनपुट/आउटपुट स्ट्रीम)
│   ├── url.js            SSHX URL पार्सर
│   ├── session.js        WebSocket, CBOR, शेल्स, subscribe
│   ├── exec.js           एंड मार्कर के साथ कमांड एक्ज़ीक्यूशन
│   ├── repl.js           REPL मोड (उसी कनेक्शन पर कई कमांड)
│   ├── attach.js         इंटरैक्टिव मोड (raw stdin)
│   └── style.js          CLI रंग और विज़ुअल पहचान
├── test/
│   ├── mock-server.js    फ़ेक SSHX सर्वर (असली प्रोटोकॉल)
│   ├── crypto.test.js
│   └── integration.test.js
├── install.sh            Linux/macOS/Termux इंस्टॉलर
├── install.ps1           Windows इंस्टॉलर
├── CHANGELOG.md          हर वर्ज़न के बदलाव
└── package.json
```

## सुरक्षा और ज़िम्मेदार उपयोग

- पूरी क्रिप्टोग्राफी लोकल होती है। किसी थर्ड पार्टी को कुछ नहीं भेजा जाता।
- Moshi का उपयोग **केवल अपने सेशन पर या मालिक की स्पष्ट अनुमति से करें**। बिना अनुमति किसी और के सेशन पर कमांड चलाना सिस्टम घुसपैठ है।
- पूरी URL (`#key` समेत) सेशन का क्रेडेंशियल है: इसे पासवर्ड की तरह संभालें। जिसके पास की है वह सेशन पढ़ और लिख सकता है।

## लाइसेंस

[MIT](LICENSE)
