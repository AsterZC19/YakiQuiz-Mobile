package com.yakiquiz.app.model

import kotlinx.serialization.Serializable

@Serializable
data class VocabItem(
    val w: String,
    val r: String,
    val p: String = "",
    val lv: String = "",
    val m: String = "",
    val ex: String = "",
    val l: String = ""
) {
    val id: String get() = "$w|$r|$lv"
}

@Serializable
data class KanjiItem(
    val c: String,
    val lv: String = "",
    val s: Int = 0,
    val on: List<String> = emptyList(),
    val kun: List<String> = emptyList(),
    val ws: List<String> = emptyList()
)

@Serializable
data class KanaData(
    val hira: KanaScript,
    val kata: KanaScript
)

@Serializable
data class KanaScript(
    val label: String = "",
    val hint: String = "",
    val groups: List<KanaGroup> = emptyList()
)

@Serializable
data class KanaGroup(
    val id: String = "",
    val name: String = "",
    val cols: List<String> = emptyList(),
    val rows: List<KanaRow> = emptyList()
)

@Serializable
data class KanaRow(
    val label: String = "",
    val cells: List<List<String>?> = emptyList()
)

@Serializable
data class KanaFlatData(
    val hira: List<KanaFlatItem> = emptyList(),
    val kata: List<KanaFlatItem> = emptyList()
)

@Serializable
data class KanaFlatItem(
    val k: String,
    val r: String,
    val group: String = "",
    val groupName: String = ""
)

@Serializable
data class KanaAidData(
    val aids: Map<String, KanaAidInfo> = emptyMap(),
    val minimalPairs: List<KanaMinimalPair> = emptyList()
)

@Serializable
data class KanaAidInfo(
    val origin: String = "",
    val mnemonic: String = "",
    val tip: String = "",
    val confusables: List<String> = emptyList()
)

@Serializable
data class KanaMinimalPair(
    val id: String = "",
    val cat: String = "",
    val a: KanaPairSide,
    val b: KanaPairSide,
    val tip: String = ""
)

@Serializable
data class KanaPairSide(
    val ja: String = "",
    val hira: String = "",
    val romaji: String = "",
    val zh: String = ""
)

@Serializable
data class LessonItem(
    val i: String,
    val lv: String = "",
    val stage: Int = 0,
    val unitNo: String = "",
    val unitCode: String = "",
    val stdTitle: String = "",
    val formula: String = "",
    val grammarPoints: List<String> = emptyList(),
    val t: String = "",
    val sub: String = "",
    val tag: String = "",
    val mins: Int = 0,
    val goal: String = "",
    val gSearch: String = "",
    val sec: List<LessonSection> = emptyList(),
    val words: List<List<String>> = emptyList(),
    val quiz: List<LessonQuiz> = emptyList(),
    val s: String = "",
    val secs: List<LessonRichSection> = emptyList()
)

@Serializable
data class LessonSection(
    val h: String = "",
    val p: String = "",
    val ex: List<List<String>> = emptyList()
)

@Serializable
data class LessonRichSection(
    val h: String = "",
    val p: String = "",
    val items: List<LessonExampleItem> = emptyList()
)

@Serializable
data class LessonExampleItem(
    val jp: String = "",
    val rd: String = "",
    val cn: String = ""
)

@Serializable
data class LessonQuiz(
    val q: String = "",
    val o: List<String> = emptyList(),
    val a: Int = 0,
    val e: String = ""
)

@Serializable
data class GrammarItem(
    val i: String,
    val p: String = "",
    val r: String = "",
    val a: List<String> = emptyList(),
    val l: String = "",
    val m: String = "",
    val u: String = "",
    val e: String = "",
    val n: String = "",
    val w: Int = 0
)

@Serializable
data class QuestionItem(
    val i: String,
    val g: String = "",
    val t: String = "choice",
    val l: String = "",
    val s: String = "",
    val p: String = "",
    val o: List<List<String>> = emptyList(),
    val a: List<Int> = emptyList(),
    val e: String = "",
    val st: String = "",
    val sn: String = "",
    val d: Int = 1
) {
    val optionTexts: List<String> get() = o.map { it.firstOrNull().orEmpty() }
    val isOrderType: Boolean get() = t == "order"
}

@Serializable
data class CorpusStats(
    val grammars: Int = 0,
    val gByLevel: Map<String, Int> = emptyMap(),
    val questions: Int = 0,
    val byLevel: Map<String, Int> = emptyMap(),
    val vocab: Int = 0,
    val vByLevel: Map<String, Int> = emptyMap(),
    val kanji: Int = 0,
    val kByLevel: Map<String, Int> = emptyMap(),
    val kana: Int = 0,
    val lessons: Int = 0,
    val lByLevel: Map<String, Int> = emptyMap()
)
