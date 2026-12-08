package com.yakiquiz.app;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Japanese text preparation for the bundled VOICEVOX Core 0.17.1 engine.
 *
 * <p>OpenJTalk already reads kanji, particles and digits correctly, so this class only
 * removes what a voice should not say out loud: dialogue speaker labels, stage brackets,
 * quiz blanks and stray symbols. Kanji, kana, {@code ー}, {@code 々}, {@code ヶ},
 * {@code ヵ} and Japanese punctuation are preserved so normal sentences keep their
 * natural reading and prosody.
 *
 * <p>Single kana (the 五十音 table and the writing practice) are converted to the
 * AquesTalk-like notation accepted by
 * {@code Synthesizer#createAudioQueryFromKana(String, int)}. Every returned syllable
 * carries an explicit accent nucleus ({@code '}) so one isolated kana is not flattened
 * into a whispered monotone.
 *
 * <p>Keeping an isolated kana on the kana query also matters for articulation: it is the
 * only path that gives {@code JaTtsEngine} a {@code Mora} whose {@code consonant} and
 * {@code consonantLength} can be inspected and stretched, so き keeps a real /k/ instead
 * of reaching the phone speaker as a bare い. A kana that fell through to the OpenJTalk
 * text path has no such mora.
 *
 * <p>Runs of two to four bare vowels (あお / あう / あい / いえ / あおい) are handed to the
 * kana query as well, with the accent nucleus on the first mora. OpenJTalk reads such a
 * run as one flat accent phrase, which is exactly the contour that lets the vocoder glide
 * あ into お and sound like the single Chinese diphthong "奥"; a pitch step right after the
 * first mora keeps the two vowels apart.
 */
public final class JaG2p {

    /**
     * Dialogue label right before a quote or a colon: {@code A「…」}, {@code B: …},
     * {@code 男：「…」}, {@code 田中「…」}. Only a short ASCII name or one of the common
     * speaker words is removed, so ordinary prose such as {@code 彼は「…」と言った} is
     * left untouched.
     */
    private static final Pattern SPEAKER = Pattern.compile(
            "(?m)(?:^|(?<=[ \\t\\u3000。！？」』]))(?:"
            + "[A-Za-z0-9]{1,3}"
            + "|男|女|男性|女性|男子|女子|先生|学生|店員|店長|客|お客さん|友人|母|父|兄|姉|弟|妹"
            + "|田中|佐藤|鈴木|高橋|山田|伊藤|渡辺|中村|小林|加藤|吉田|山本|木村|清水|太郎|花子"
            + ")(?:[ \\t\\u3000]*:[ \\t\\u3000]*|[ \\t\\u3000]*(?=[「『]))");

    /**
     * Quiz blanks and answer markers: {@code （　）}, {@code ( )}, {@code [_]},
     * {@code [★]}, {@code ___}, {@code ★}. NFKC turns {@code （　）} into {@code ( )}
     * and {@code ＿} into {@code _}, so the ASCII forms are what actually match.
     */
    private static final Pattern BLANK = Pattern.compile(
            "\\([ \\t\\u3000]*\\)"
            + "|\\[[ \\t\\u3000]*(?:_+|★|☆|\\?)?[ \\t\\u3000]*\\]"
            + "|_+|★+|☆+");

    private static final Pattern SPACE_RUN = Pattern.compile("[ \\t\\u3000]+");
    private static final Pattern PAUSE_RUN = Pattern.compile("[、，,]{2,}");
    private static final Pattern PAUSE_BEFORE_PUNCT = Pattern.compile("[、，,][ \\t]*([。！？.!?])");
    private static final Pattern STRAY_PAUSE_AFTER_NEWLINE = Pattern.compile("\\n[、，,]+");
    private static final Pattern STRAY_PAUSE_BEFORE_NEWLINE = Pattern.compile("[、，,]+\\n");
    private static final Pattern CONTROL = Pattern.compile("[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]");
    private static final Pattern SYMBOL_PAUSE = Pattern.compile("[…‥・･]+");
    private static final Pattern TILDE = Pattern.compile("[~〜〰]");
    private static final Pattern BRACKETS = Pattern.compile("[「」『』【】〈〉《》\\[\\](){}]");
    private static final Pattern LEADING_PAUSE = Pattern.compile("^[、。.,，\\s]+");
    private static final Pattern TRAILING_PAUSE = Pattern.compile("[、，,]+$");

    /** AquesTalk-like notation for kana whose plain form is ambiguous or unvoiced. */
    private static final Map<String, String> SPECIAL_MORA = new HashMap<>();

    static {
        SPECIAL_MORA.put("ヲ", "オ'");   // modern pronunciation is "o"
        SPECIAL_MORA.put("ヰ", "イ'");
        SPECIAL_MORA.put("ヱ", "エ'");
        SPECIAL_MORA.put("ヵ", "カ'");
        SPECIAL_MORA.put("ヶ", "ケ'");
        SPECIAL_MORA.put("ッ", "ツ'");   // standalone small tsu: a short, clean "tsu"
        SPECIAL_MORA.put("ン", "ン'");
        SPECIAL_MORA.put("ァ", "ア'");
        SPECIAL_MORA.put("ィ", "イ'");
        SPECIAL_MORA.put("ゥ", "ウ'");
        SPECIAL_MORA.put("ェ", "エ'");
        SPECIAL_MORA.put("ォ", "オ'");
        SPECIAL_MORA.put("ャ", "ヤ'");
        SPECIAL_MORA.put("ュ", "ユ'");
        SPECIAL_MORA.put("ョ", "ヨ'");
        SPECIAL_MORA.put("ヮ", "ワ'");
        SPECIAL_MORA.put("ヷ", "ヴァ'");
        SPECIAL_MORA.put("ヸ", "ヴィ'");
        SPECIAL_MORA.put("ヹ", "ヴェ'");
        SPECIAL_MORA.put("ヺ", "ヴォ'");
    }

    private JaG2p() {
    }

    /**
     * Normalises text for OpenJTalk: strips speaker labels and brackets, turns quiz blanks
     * and whitespace into a short pause, and keeps kanji/kana/digits intact.
     */
    public static String cleanJapanese(String raw) {
        if (raw == null) return "";
        String text = Normalizer.normalize(raw, Normalizer.Form.NFKC);
        text = text.replace("\r\n", "\n").replace('\r', '\n');

        text = SPEAKER.matcher(text).replaceAll(" ");
        text = BLANK.matcher(text).replaceAll("、");
        text = BRACKETS.matcher(text).replaceAll("");
        text = SYMBOL_PAUSE.matcher(text).replaceAll("、");
        text = TILDE.matcher(text).replaceAll("");
        text = CONTROL.matcher(text).replaceAll("");

        // Keep Japanese question/exclamation marks; NFKC has folded them to ASCII.
        text = text.replace('?', '\uFF1F').replace('!', '\uFF01');

        text = SPACE_RUN.matcher(text).replaceAll("、");
        text = PAUSE_RUN.matcher(text).replaceAll("、");
        text = PAUSE_BEFORE_PUNCT.matcher(text).replaceAll("$1");
        text = STRAY_PAUSE_AFTER_NEWLINE.matcher(text).replaceAll("\n");
        text = STRAY_PAUSE_BEFORE_NEWLINE.matcher(text).replaceAll("\n");

        text = text.replaceAll("_{1,}", "");
        text = text.replaceAll("[。]{2,}", "。");
        text = text.replaceAll("[！]{2,}", "！");
        text = text.replaceAll("[？]{2,}", "？");
        text = LEADING_PAUSE.matcher(text).replaceAll("");
        text = TRAILING_PAUSE.matcher(text).replaceAll("");
        return text.trim();
    }

    /**
     * Converts a single kana (or a short pure-kana syllable such as きゃ / ファ / ティ),
     * or a run of two to four bare vowels (あお / あう / いえ / あおい), to VOICEVOX's
     * AquesTalk-like kana notation with an explicit accent mark.
     *
     * @return the kana notation, or {@code null} when the input is not a single pure-kana
     *         syllable or a bare-vowel run (kanji, latin letters, digits, punctuation,
     *         mixed kana consonants, ...). Callers must then fall back to
     *         {@code createAudioQuery(text, styleId)}.
     */
    public static String toAquesTalkKana(String raw) {
        if (raw == null) return null;
        String text = Normalizer.normalize(raw, Normalizer.Form.NFKC).trim();
        if (text.isEmpty()) return null;

        StringBuilder katakana = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c >= '\u3041' && c <= '\u3096') c = (char) (c + 0x60);
            katakana.append(c);
        }
        String kana = katakana.toString();

        // At most four morae: one mora (plus optional small kana) or a four-vowel run.
        if (kana.length() > 4) return null;
        for (int i = 0; i < kana.length(); i++) {
            char c = kana.charAt(i);
            if (c < '\u30A1' || c > '\u30FA') return null;
        }

        String special = SPECIAL_MORA.get(kana);
        if (special != null) return special;

        // One mora, optionally followed by a small vowel / yoon: at most three chars.
        if (kana.length() <= 3 && isMoraHead(kana.charAt(0)) && allMoraTails(kana, 1)) {
            return kana + "'";
        }

        // 連母音: two to four bare vowels with no consonant between them. The accent
        // nucleus goes on the first mora, so the pitch steps down before the next vowel
        // instead of holding one flat contour across both.
        if (kana.length() >= 2 && isPureVowelKana(kana)) {
            return kana.charAt(0) + "'" + kana.substring(1);
        }
        return null;
    }

    /**
     * True when the input is a run of two to four bare vowels (あお / あう / いえ / あおい),
     * i.e. 連母音 with no consonant to separate the vowels. Callers use this to route a
     * plain-text reading through the kana query as well.
     */
    public static boolean isVowelRun(String raw) {
        if (raw == null) return false;
        String text = Normalizer.normalize(raw, Normalizer.Form.NFKC).trim();
        int length = text.length();
        if (length < 2 || length > 4) return false;
        for (int i = 0; i < length; i++) {
            char c = text.charAt(i);
            if (c >= '\u3041' && c <= '\u3096') c = (char) (c + 0x60);
            if ("アイウエオ".indexOf(c) < 0) return false;
        }
        return true;
    }

    private static boolean isMoraHead(char c) {
        if (c < '\u30A1' || c > '\u30FA') return false;
        switch (c) {
            case 'ァ': case 'ィ': case 'ゥ': case 'ェ': case 'ォ':
            case 'ッ':
            case 'ャ': case 'ュ': case 'ョ':
            case 'ヮ': case 'ヵ': case 'ヶ':
                return false;
            default:
                return true;
        }
    }

    private static boolean isMoraTail(char c) {
        switch (c) {
            case 'ァ': case 'ィ': case 'ゥ': case 'ェ': case 'ォ':
            case 'ャ': case 'ュ': case 'ョ':
                return true;
            default:
                return false;
        }
    }

    /** True when every char from {@code from} on is a small kana that rides the head mora. */
    private static boolean allMoraTails(String kana, int from) {
        for (int i = from; i < kana.length(); i++) {
            if (!isMoraTail(kana.charAt(i))) return false;
        }
        return true;
    }

    /** The five bare vowels: a run of them is exactly where 連母音 gliding happens. */
    private static boolean isPureVowelKana(String kana) {
        for (int i = 0; i < kana.length(); i++) {
            if ("アイウエオ".indexOf(kana.charAt(i)) < 0) return false;
        }
        return true;
    }

    /**
     * Splits a sentence for synthesis. Prefers hard punctuation, then Japanese commas,
     * then a plain character limit, and never splits a surrogate pair in half.
     */
    public static List<String> splitChunks(String text, int maxChars) {
        if (maxChars < 1) throw new IllegalArgumentException("maxChars must be positive");
        List<String> chunks = new ArrayList<>();
        if (text == null) return chunks;
        int start = 0;
        while (start < text.length()) {
            int limit = start + Math.min(maxChars, text.length() - start);
            int end = start;
            int soft = start;
            while (end < limit) {
                char c = text.charAt(end++);
                if ("。！？.!?\n".indexOf(c) >= 0) break;
                if ("、，, \u3000".indexOf(c) >= 0) soft = end;
            }
            if (end == limit && end < text.length() && "。！？.!?\n".indexOf(text.charAt(end - 1)) < 0) {
                if (soft > start + maxChars / 2) end = soft;
                else if (end > start + 1 && Character.isHighSurrogate(text.charAt(end - 1))) end--;
            }
            String chunk = text.substring(start, end).trim();
            if (!chunk.isEmpty()) chunks.add(chunk);
            start = end;
        }
        return chunks;
    }
}