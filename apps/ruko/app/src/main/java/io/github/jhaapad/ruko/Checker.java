package io.github.jhaapad.ruko;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Reads a message for the common signs of a scam or a misleading forward. Word rules only, on the phone. */
public final class Checker {
    public static final int SCAM = 0, FORWARD = 1, LINK = 2;
    public static final class Rule {
        final int kind, weight; final Pattern p; public final String en, hi;
        Rule(int kind, int weight, String regex, String en, String hi) { this.kind = kind; this.weight = weight; this.p = Pattern.compile(regex, Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE | Pattern.UNICODE_CHARACTER_CLASS); this.en = en; this.hi = hi; }
    }
    public static final class Flag { public final Rule rule; public final int start, end; public final String text; Flag(Rule r, int s, int e, String t) { rule = r; start = s; end = e; text = t; } }
    public static final class LinkInfo { public final String url, host; public final List<String> en = new ArrayList<>(), hi = new ArrayList<>(); LinkInfo(String u, String h) { url = u; host = h; } }
    public static final class Result {
        public final List<Flag> flags = new ArrayList<>(); public final List<LinkInfo> links = new ArrayList<>();
        public int scam, forward; public int verdict; // 0 calm, 1 careful, 2 scam, 3 forward
    }

    static final Rule[] RULES = {
        // ---------- scams ----------
        new Rule(SCAM, 4, "\\b(?:share|send|tell|give|forward)\\b[^.\\n]{0,30}\\bOTP\\b|\\bOTP\\b[^.\\n]{0,30}\\b(?:share|send|tell|batao|bataye)|ओटीपी[^।\\n]{0,30}(?:बताएं|बताइए|भेजें|शेयर)|(?:बताएं|भेजें)[^।\\n]{0,20}ओटीपी",
            "Asks for an OTP. No bank, shop or office ever needs your OTP. Anyone who asks is trying to take money.", "ओटीपी माँग रहा है। कोई बैंक या दफ़्तर कभी आपका ओटीपी नहीं माँगता। जो माँगे, वह पैसे निकालना चाहता है।"),
        new Rule(SCAM, 4, "\\b(?:UPI|ATM)\\s*PIN\\b|\\bPIN\\b[^.\\n]{0,25}\\b(?:receive|to get|enter)|पिन\\s*(?:डालें|दर्ज)",
            "Mentions your PIN. You never need a PIN to receive money, only to send it.", "पिन की बात है। पैसे पाने के लिए कभी पिन नहीं डालना पड़ता, सिर्फ़ भेजने के लिए।"),
        new Rule(SCAM, 3, "\\bKYC\\b|\\bके\\s*वाई\\s*सी\\b|केवाईसी",
            "Talks about KYC. Banks do not update KYC through links in messages.", "केवाईसी की बात है। बैंक मैसेज के लिंक से केवाईसी अपडेट नहीं करवाते।"),
        new Rule(SCAM, 3, "\\b(?:account|a/c|card|sim|number|wallet|pan|aadhaa?r)\\b[^.\\n]{0,40}\\b(?:block|blocked|suspend|suspended|deactivat\\w*|clos\\w*|freez\\w*|expir\\w*)|(?:खाता|अकाउंट|कार्ड|सिम|नंबर)[^।\\n]{0,30}(?:बंद|ब्लॉक|निलंबित)",
            "Says your account, card or SIM will be blocked. This is the most common way scammers make people panic.", "कहता है कि आपका खाता, कार्ड या सिम बंद हो जाएगा। घबराहट पैदा करना ठगों का सबसे आम तरीक़ा है।"),
        new Rule(SCAM, 3, "\\b(?:electricity|power|bijli)\\b[^.\\n]{0,40}\\b(?:disconnect\\w*|cut|kat)|बिजली[^।\\n]{0,30}(?:कट|काट|बंद)",
            "Threatens to cut your electricity tonight. Power companies do not do this by text with a personal phone number.", "बिजली काटने की धमकी है। बिजली कंपनियाँ किसी के निजी नंबर से ऐसा मैसेज नहीं भेजतीं।"),
        new Rule(SCAM, 3, "\\b(?:you have won|you(?:'ve| have) been selected|lucky draw|lottery|jackpot|prize money|cash prize|KBC|kaun banega)\\b|लॉटरी|इनाम|लकी\\s*ड्रॉ|आप\\s*जीत",
            "Says you won a prize or a lottery you never entered.", "कहता है कि आपने इनाम या लॉटरी जीती, जिसमें आपने हिस्सा ही नहीं लिया।"),
        new Rule(SCAM, 3, "\\b(?:registration|processing|security|delivery|activation|customs)\\s+(?:fee|charge|amount)|शुल्क\\s*(?:जमा|भरें)",
            "Asks you to pay a fee first to get money, a job or a parcel.", "पैसे, नौकरी या पार्सल पाने से पहले फ़ीस भरने को कहता है।"),
        new Rule(SCAM, 5, "\\b(?:earn|kamaye|kamao)\\b[^.\\n]{0,30}(?:₹|rs\\.?|inr|rupees|daily|per day|weekly)|\\b(?:work from home|part[- ]time job|like (?:videos|posts) and earn|simple task|daily income)\\b|घर\\s*बैठे[^।\\n]{0,20}(?:कमाएं|कमाई)|रोज़?\\s*₹",
            "Promises easy money for simple tasks or work from home. These usually end with you paying them.", "आसान काम के बदले पैसे का वादा है। ऐसे काम अक्सर आपसे ही पैसे ऐंठने पर ख़त्म होते हैं।"),
        new Rule(SCAM, 3, "\\b(?:double your money|guaranteed returns?|assured returns?|risk[- ]free|100% (?:profit|return))\\b|पैसा\\s*डबल|गारंटी\\s*रिटर्न",
            "Promises guaranteed or doubled money. Real investments never guarantee that.", "गारंटी या दोगुने पैसे का वादा है। असली निवेश में ऐसी गारंटी नहीं होती।"),
        new Rule(SCAM, 4, "\\b(?:digital arrest|arrest warrant|drugs? (?:found|seized)|money laundering|narcotics)\\b|डिजिटल\\s*अरेस्ट|गिरफ़?्तारी\\s*वारंट",
            "Threatens arrest. Police and agencies never arrest anyone over a call or a video chat, and never ask for money to settle it.", "गिरफ़्तारी की धमकी है। पुलिस या कोई एजेंसी फ़ोन या वीडियो कॉल पर गिरफ़्तार नहीं करती, न पैसे माँगती है।"),
        new Rule(SCAM, 2, "\\b(?:parcel|courier|fedex|dhl|india post|consignment)\\b[^.\\n]{0,40}\\b(?:held|stuck|seized|pending|undelivered|return\\w*)|पार्सल[^।\\n]{0,30}(?:रुका|रोका|अटका)",
            "Says a parcel is stuck. A common lead-in to a fee or an arrest threat.", "कहता है कि पार्सल अटका है। यह अक्सर फ़ीस या धमकी की शुरुआत होती है।"),
        new Rule(SCAM, 4, "\\b(?:anydesk|teamviewer|quick ?support|rustdesk|screen ?share)\\b",
            "Asks you to install a screen-sharing app. That lets a stranger see and control your phone.", "स्क्रीन शेयर करने वाला ऐप डालने को कहता है। इससे कोई अनजान आपका फ़ोन चला सकता है।"),
        new Rule(SCAM, 3, "\\.apk\\b|\\b(?:download|install)\\b[^.\\n]{0,25}\\b(?:this app|the app|apk)\\b",
            "Asks you to install an app from a link, not from the Play Store.", "प्ले स्टोर के बाहर के लिंक से ऐप डालने को कहता है।"),
        new Rule(SCAM, 3, "\\b(?:scan|स्कैन)\\b[^.\\n]{0,30}\\b(?:QR|क्यूआर)\\b[^.\\n]{0,30}\\b(?:receive|get|पाने)|to receive (?:the )?(?:money|payment|amount)",
            "Asks you to scan a code or approve a request to receive money. Scanning a code or entering a PIN always sends money out.", "पैसे पाने के लिए कोड स्कैन करने को कहता है। कोड स्कैन करने और पिन डालने से पैसे हमेशा जाते हैं, आते नहीं।"),
        new Rule(SCAM, 2, "\\b(?:within|in)\\s+(?:24|48|2|1)\\s*(?:hours?|hrs?)\\b|\\b(?:today only|immediately|urgent(?:ly)?|right now|last chance|expires? today|before midnight)\\b|तुरंत|आज\\s*रात|अभी\\s*तुरंत|आख़?िरी\\s*मौक़?ा",
            "Rushes you. Scams push you to act before you can think or ask someone.", "जल्दबाज़ी करवा रहा है। ठग चाहते हैं कि आप सोचने या किसी से पूछने से पहले कदम उठा लें।"),
        new Rule(SCAM, 2, "\\b(?:call|contact|whatsapp|dial)\\b[^.\\n]{0,25}(?:\\+?91[\\s-]?)?[6-9]\\d{4}[\\s-]?\\d{5}\\b|(?:कॉल|संपर्क)[^।\\n]{0,25}[6-9]\\d{9}",
            "Asks you to call or message a personal mobile number. Real companies use their official numbers.", "किसी निजी मोबाइल नंबर पर कॉल करने को कहता है। असली कंपनियाँ अपने आधिकारिक नंबर देती हैं।"),
        new Rule(SCAM, 2, "\\b(?:dear customer|dear user|valued customer|dear sir/madam)\\b|प्रिय\\s*ग्राहक",
            "Does not use your name. Your own bank knows your name.", "आपका नाम नहीं लेता। आपका बैंक आपका नाम जानता है।"),
        new Rule(SCAM, 2, "\\b(?:refund|cashback|reward points?|redeem)\\b[^.\\n]{0,30}\\b(?:click|link|claim|expire\\w*)",
            "Offers a refund or reward through a link.", "लिंक के ज़रिए रिफ़ंड या रिवॉर्ड देने की बात है।"),
        // ---------- forwards ----------
        new Rule(FORWARD, 3, "\\b(?:forward|share|send) (?:this|it)?\\s*(?:to|with)\\s*(?:all|everyone|every|maximum|max|10|20|your)\\b|\\bshare (?:it )?(?:as )?(?:much|maximum|widely)\\b|\\bforward(?:ed)? as received\\b|आगे\\s*(?:भेजें|भेजो|फ़?ॉरवर्ड)|(?:सभी|सब|हर)\\s*(?:ग्रुप|ग्रुपों|लोगों|दोस्तों|परिवार)?\\s*(?:में|को)\\s*(?:ज़?रूर\\s*)?(?:भेजें|भेजो|भेजिए|शेयर|फ़?ॉरवर्ड)|कम\\s*से\\s*कम\\s*\\d+\\s*(?:लोगों|ग्रुप)|ज़?्यादा\\s*से\\s*ज़?्यादा\\s*(?:शेयर|भेजें)",
            "Asks you to forward it to everyone. True news rarely needs to beg to be shared.", "सबको आगे भेजने को कहता है। सच्ची ख़बर को फैलाने की गुहार नहीं लगानी पड़ती।"),
        new Rule(FORWARD, 3, "\\b(?:NASA|WHO|UNESCO|UNICEF|ISRO|RBI|Supreme Court|Prime Minister|PMO|Google|Microsoft)\\b[^.\\n]{0,30}\\b(?:says|said|confirmed|announced|declared|warns?|report)",
            "Names a famous organisation as its source but gives no link to it. That is easy to make up.", "किसी बड़ी संस्था का नाम लेता है पर कोई लिंक नहीं देता। ऐसा गढ़ना आसान है।"),
        new Rule(FORWARD, 3, "\\b(?:100% cure|miracle|cures? (?:cancer|diabetes|covid|corona)|doctors (?:don'?t|do not) want you to know|secret remedy|no side effects)\\b|चमत्कार|रामबाण|100%\\s*इलाज",
            "Promises a miracle cure. Real treatments come with doctors and evidence, not forwards.", "चमत्कारी इलाज का दावा है। असली इलाज डॉक्टर और सबूत से आता है, फ़ॉरवर्ड से नहीं।"),
        new Rule(FORWARD, 2, "\\b(?:breaking|urgent news|very important|must read|share before (?:it'?s )?deleted|before it gets deleted|media won'?t show)\\b|ब्रेकिंग|ज़?रूरी\\s*सूचना|मीडिया\\s*नहीं\\s*दिखाएगा",
            "Uses alarm words like BREAKING or \"before it is deleted\".", "BREAKING या \"डिलीट होने से पहले\" जैसे डराने वाले शब्द हैं।"),
        new Rule(FORWARD, 2, "\\b(?:government|govt|sarkar|modi|pm)\\b[^.\\n]{0,40}\\b(?:giving|will give|is giving|free)\\b[^.\\n]{0,30}(?:₹|rs\\.?|rupees|laptop|phone|recharge|scooty)|सरकार[^।\\n]{0,40}(?:दे\\s*रही|देगी|मुफ़?्त)[^।\\n]{0,30}(?:₹|रुपये|रुपए|लैपटॉप|फ़?ोन|रिचार्ज|स्कूटी|\\d)|सरकार[^।\\n]{0,40}(?:₹|रुपये|रुपए|लैपटॉप|फ़?ोन|रिचार्ज|स्कूटी)[^।\\n]{0,20}(?:दे\\s*रही|देगी|मुफ़?्त|बाँट|बांट)",
            "Says the government is giving everyone money or a free phone. Real schemes are announced on official sites, not through forwards with links.", "कहता है कि सरकार सबको पैसे या मुफ़्त फ़ोन दे रही है। असली योजनाएँ सरकारी वेबसाइट पर आती हैं, फ़ॉरवर्ड के लिंक से नहीं।"),
        new Rule(FORWARD, 1, "\\b(?:from tomorrow|from today|new rule|from \\d{1,2}(?:st|nd|rd|th)?\\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))\\b|कल\\s*से|नया\\s*नियम",
            "Announces a new rule from tomorrow. Check it on an official site before believing it.", "कल से नया नियम बताता है। मानने से पहले किसी सरकारी साइट पर जाँच लें।"),
    };

    static final Pattern URL = Pattern.compile("(?i)\\b((?:https?://|www\\.)[^\\s<>\"')\\]]+|[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.(?:com|in|net|org|xyz|top|click|info|live|site|online|link|ly|gl|me|co|io|app|shop|club|buzz|icu|vip|cc|tk|ml|ga|cf|gq)(?:/[^\\s<>\"')\\]]*)?)");
    static final String[] SHORT = {"bit.ly", "tinyurl.com", "cutt.ly", "rb.gy", "t.ly", "is.gd", "shorturl.at", "tiny.cc", "rebrand.ly", "ow.ly", "t.co", "goo.gl", "s.id", "v.gd", "shorturl.gg", "bitly.com"};
    static final String[] CHEAP = {".xyz", ".top", ".click", ".live", ".site", ".online", ".link", ".shop", ".club", ".buzz", ".icu", ".vip", ".tk", ".ml", ".ga", ".cf", ".gq", ".cc", ".info"};
    static final String[] BRANDS = {"sbi", "hdfc", "icici", "axis", "kotak", "paytm", "phonepe", "gpay", "googlepay", "amazon", "flipkart", "jio", "airtel", "bsnl", "uidai", "aadhaar", "aadhar", "incometax", "epfo", "irctc", "indiapost", "npci", "bhim", "whatsapp", "netflix"};
    // the brands' own sites, so that a real link is not marked as an imitation
    static final String[] REAL = {"sbi.co.in", "onlinesbi.sbi", "hdfcbank.com", "icicibank.com", "axisbank.com", "kotak.com", "paytm.com", "phonepe.com", "pay.google.com", "amazon.in", "amazon.com", "flipkart.com", "jio.com", "airtel.in", "bsnl.co.in", "uidai.gov.in", "myaadhaar.uidai.gov.in", "incometax.gov.in", "epfindia.gov.in", "irctc.co.in", "indiapost.gov.in", "npci.org.in", "whatsapp.com", "netflix.com"};

    public static Result check(String text) {
        Result r = new Result(); if (text == null) return r;
        for (Rule rule : RULES) {
            Matcher m = rule.p.matcher(text);
            if (m.find()) { r.flags.add(new Flag(rule, m.start(), m.end(), m.group())); if (rule.kind == SCAM) r.scam += rule.weight; else r.forward += rule.weight; }
        }
        // shouting and piles of exclamation marks
        int caps = 0, words = 0; Matcher w = Pattern.compile("\\b[A-Za-z]{3,}\\b").matcher(text); while (w.find()) { words++; if (w.group().equals(w.group().toUpperCase(Locale.ROOT))) caps++; }
        int bangs = 0; for (char c : text.toCharArray()) if (c == '!') bangs++;
        if ((words >= 8 && caps * 3 >= words) || bangs >= 5) { r.forward += 1; r.flags.add(new Flag(new Rule(FORWARD, 1, "x", "Lots of CAPITALS or exclamation marks. Writing that shouts is trying to make you feel, not think.", "बहुत सारे बड़े अक्षर या विस्मयादिबोधक चिह्न। चिल्लाती लिखावट सोचने नहीं, महसूस करवाने के लिए होती है।"), 0, 0, "")); }
        // links
        Matcher m = URL.matcher(text);
        while (m.find()) {
            String u = m.group(1); String h = u.replaceFirst("(?i)^https?://", "").replaceFirst("[/?#].*$", "").toLowerCase(Locale.ROOT).replaceFirst("^www\\.", "");
            if (h.matches("\\d+(\\.\\d+)*") && !h.matches("(\\d{1,3}\\.){3}\\d{1,3}")) continue; // a number like 2.5, not a link
            LinkInfo li = new LinkInfo(u, h); int pts = 0;
            for (String s : SHORT) if (h.equals(s)) { li.en.add("A short link hides where it really goes."); li.hi.add("छोटा लिंक असली पता छिपाता है।"); pts += 2; }
            if (h.matches("(\\d{1,3}\\.){3}\\d{1,3}")) { li.en.add("The address is only numbers, not a name."); li.hi.add("पते में नाम नहीं, सिर्फ़ अंक हैं।"); pts += 3; }
            if (h.startsWith("xn--") || h.contains(".xn--")) { li.en.add("Uses letters that look like English but are not."); li.hi.add("ऐसे अक्षर हैं जो अंग्रेज़ी जैसे दिखते हैं पर हैं नहीं।"); pts += 3; }
            for (String c : CHEAP) if (h.endsWith(c)) { li.en.add("Ends in " + c + ", a cheap ending that banks and offices do not use."); li.hi.add(c + " पर ख़त्म होता है, जो बैंक या दफ़्तर इस्तेमाल नहीं करते।"); pts += 2; break; }
            if (u.toLowerCase(Locale.ROOT).startsWith("http://")) { li.en.add("Not a secure (https) link."); li.hi.add("सुरक्षित (https) लिंक नहीं है।"); pts += 1; }
            boolean real = false; for (String s : REAL) if (h.equals(s) || h.endsWith("." + s)) real = true;
            if (!real) for (String b : BRANDS) if (h.replace("-", "").replace(".", "").contains(b)) { li.en.add("Uses the name " + b + " but is not " + b + "'s own site."); li.hi.add(b + " का नाम लेता है, पर यह उसकी अपनी साइट नहीं है।"); pts += 3; break; }
            if (h.chars().filter(ch -> ch == '-').count() >= 2) { li.en.add("Many hyphens in the address, common in fake sites."); li.hi.add("पते में कई डैश हैं, जो नक़ली साइटों में आम है।"); pts += 1; }
            if (real) { li.en.add("This is the company's own address."); li.hi.add("यह कंपनी का अपना पता है।"); }
            r.links.add(li); r.scam += Math.min(4, pts);
        }
        if (!r.links.isEmpty() && r.scam > 0) r.scam += 1; // a link together with any other sign
        r.verdict = r.scam >= 5 ? 2 : r.forward >= 4 ? 3 : (r.scam >= 2 || r.forward >= 2) ? 1 : 0;
        return r;
    }
}
