import Foundation

/// Japanese text preparation for VOICEVOX Core (1:1 port of Android JaG2p.java, nil-safe).
enum JaG2p {
    private static let speakerPrefix = try? NSRegularExpression(
        pattern: #"(?:^|(?<=[\n。？！]))[\s　]*(?:[A-Za-zＡ-Ｚａ-ｚ][0-9０-９]?|男|女|店員|客|先生|学生|母|父|子|田中|山田|佐藤|鈴木|木村|高橋|渡辺|小林|吉田|山本|中村|会話)[\s　]*(?:[:：]|(?=[「『]))"#
    )
    private static let blankPattern = try? NSRegularExpression(
        pattern: #"(?:[（(][\s　_＿★☆＊*・\-－]*[）)]|\[[\s　_＿★☆＊*]*\]|[＿_]{2,}|[★☆]+|＿)"#
    )
    private static let bracketsPattern = try? NSRegularExpression(
        pattern: #"[「」『』【】〔〕《》〈〉（）()\[\]｛｝{}“”"']"#
    )
    private static let spaceRun = try? NSRegularExpression(pattern: #"[ \t\u{3000}]+"#)
    private static let multiPause = try? NSRegularExpression(pattern: #"、{2,}"#)
    private static let pauseBeforePunct = try? NSRegularExpression(pattern: #"、+([。？！])"#)
    private static let strayPauseAfterBreak = try? NSRegularExpression(pattern: #"\n、+"#)
    private static let leadingPause = try? NSRegularExpression(pattern: #"^[、\s]+"#)
    private static let trailingPause = try? NSRegularExpression(pattern: #"[、\s]+$"#)

    private static let smallKana: Set<Character> = Set("ァィゥェォャュョヮヵヶ")

    static func cleanJapanese(_ raw: String?) -> String {
        guard let raw, !raw.isEmpty else { return "" }
        var s = raw.precomposedStringWithCompatibilityMapping
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")

        s = replace(speakerPrefix, in: s, with: " ")
        s = replace(blankPattern, in: s, with: "、")
        s = replace(bracketsPattern, in: s, with: " ")
        s = s
            .replacingOccurrences(of: "?", with: "？")
            .replacingOccurrences(of: "!", with: "！")
            .replacingOccurrences(of: ",", with: "、")
            .replacingOccurrences(of: "，", with: "、")
            .replacingOccurrences(of: "．", with: "。")
            .replacingOccurrences(of: "…", with: "、")
            .replacingOccurrences(of: "・", with: "、")

        s = replace(spaceRun, in: s, with: "、")
        s = replace(multiPause, in: s, with: "、")
        s = replace(pauseBeforePunct, in: s, with: "$1")
        s = replace(strayPauseAfterBreak, in: s, with: "\n")
        s = replace(leadingPause, in: s, with: "")
        s = replace(trailingPause, in: s, with: "")
        return s.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func splitChunks(_ text: String, maxChars: Int = 90) -> [String] {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return [] }
        let limit = max(16, maxChars)

        var sentences: [String] = []
        var cur = ""
        for ch in trimmed {
            if ch == "\n" {
                let piece = cur.trimmingCharacters(in: .whitespacesAndNewlines)
                if !piece.isEmpty { sentences.append(piece) }
                cur = ""
                continue
            }
            cur.append(ch)
            if ch == "。" || ch == "？" || ch == "！" {
                let piece = cur.trimmingCharacters(in: .whitespacesAndNewlines)
                if !piece.isEmpty { sentences.append(piece) }
                cur = ""
            }
        }
        let rem = cur.trimmingCharacters(in: .whitespacesAndNewlines)
        if !rem.isEmpty { sentences.append(rem) }

        var out: [String] = []
        for s in sentences {
            if s.count <= limit {
                out.append(s)
            } else {
                appendSubChunks(s, limit: limit, into: &out)
            }
        }
        return out
    }

    private static func appendSubChunks(_ s: String, limit: Int, into out: inout [String]) {
        let clauses = s.split(separator: "、", omittingEmptySubsequences: true).map { String($0) }
        var buf = ""
        for (idx, clause) in clauses.enumerated() {
            let part = idx < clauses.count - 1 ? clause + "、" : clause
            if buf.count + part.count <= limit {
                buf += part
            } else {
                if !buf.isEmpty {
                    out.append(buf)
                    buf = ""
                }
                if part.count <= limit {
                    buf = part
                } else {
                    var start = part.startIndex
                    while start < part.endIndex {
                        let end = part.index(start, offsetBy: limit, limitedBy: part.endIndex) ?? part.endIndex
                        out.append(String(part[start..<end]))
                        start = end
                    }
                }
            }
        }
        if !buf.isEmpty { out.append(buf) }
    }

    /// Converts a single Gojuon / yoon / foreign kana syllable into VOICEVOX AquesTalk kana with explicit accent `'`.
    static func toAquesTalkKana(_ raw: String?) -> String? {
        guard let raw else { return nil }
        let s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty else { return nil }

        var kata = ""
        for scalar in s.unicodeScalars {
            let v = scalar.value
            if v >= 0x3041 && v <= 0x3096 {
                if let k = UnicodeScalar(v + 0x60) { kata.unicodeScalars.append(k) }
            } else if v >= 0x30A1 && v <= 0x30F6 {
                kata.unicodeScalars.append(scalar)
            } else {
                return nil
            }
        }

        switch kata {
        case "ヲ": return "オ'"
        case "ッ": return "ツ'"
        case "ン": return "ン'"
        case "ヰ": return "イ'"
        case "ヱ": return "エ'"
        case "ァ": return "ア'"
        case "ィ": return "イ'"
        case "ゥ": return "ウ'"
        case "ェ": return "エ'"
        case "ォ": return "オ'"
        case "ャ": return "ヤ'"
        case "ュ": return "ユ'"
        case "ョ": return "ヨ'"
        case "ヮ": return "ワ'"
        default: break
        }

        let chars = Array(kata)
        if chars.count == 1 {
            return kata + "'"
        }
        if chars.count == 2 && !smallKana.contains(chars[0]) && smallKana.contains(chars[1]) {
            return kata + "'"
        }
        return nil
    }

    private static func replace(_ regex: NSRegularExpression?, in text: String, with template: String) -> String {
        guard let regex else { return text }
        let range = NSRange(text.startIndex..<text.endIndex, in: text)
        return regex.stringByReplacingMatches(in: text, options: [], range: range, withTemplate: template)
    }
}
