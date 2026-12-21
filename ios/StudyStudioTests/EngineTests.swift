import Foundation
import XCTest
#if canImport(StudyCore)
@testable import StudyCore
#else
@testable import StudyStudio
#endif

// Ported from the web app's Vitest suite (test/rounds, map, pack, progress-file), so both apps behave the same.

private let day: Millis = 86_400_000
private let noon: Millis = {
    var c = DateComponents(); c.year = 2026; c.month = 12; c.day = 5; c.hour = 12
    return Int(Calendar.current.date(from: c)!.timeIntervalSince1970 * 1000)
}()
private func local(_ d: Int, _ h: Int, _ m: Int) -> Millis {
    var c = DateComponents(); c.year = 2026; c.month = 12; c.day = d; c.hour = h; c.minute = m
    return Int(Calendar.current.date(from: c)!.timeIntervalSince1970 * 1000)
}
private let first: Random = { 0 }

// MARK: Rounds

private let unit1 = "Study Unit 1: Fruit"
/// Per topic: 1–2 explain and 3–4 pick as normal cards, 5–6 explain and 7–8 pick as angle cards, questions first.
private func roundCards(_ prefix: String) -> [Card] {
    [3, 1, 4, 2, 7, 5, 8, 6].map { i in
        Card(id: "\(prefix)\(i)", kind: [1, 2, 5, 6].contains(i) ? .explain : .pick, prompt: "?", choices: ["A", "B"],
             answer: 0, why: ".", angle: i > 4 ? true : nil)
    }
}
private let roundPack = Pack(subject: "Test", topics: ["Apples", "Pears"].map { TopicPack(unit: unit1, topic: $0, cards: roundCards(String($0.prefix(1)))) })
private func question(_ topic: String, _ i: Int) -> Question {
    Question(id: "\(topic)\(i)", section: "S", topic: topic, unit: unit1, text: "?", options: ["A", "B"], answer: 0, explanation: ".")
}
private let roundBank = Bank(name: "Test", sections: [Section(name: "S", weight: 1)],
                             questions: [0, 1, 2].flatMap { [question("Apples", $0), question("Pears", $0)] })

private func play(_ study: Study, _ right: Bool, _ sure: Bool, _ at: Millis) -> Study {
    let round = nextRound(roundPack, roundBank, study, at, first)!
    return finishRound(study, round, CheckResult(topic: round.topic.topic, questionId: round.question!.id, right: right, sure: sure, at: at))
}

final class RoundTests: XCTestCase {
    func testNewTopicOpensWithGuessThenTwoExplanationsThenOneQuestion() {
        let round = nextRound(roundPack, roundBank, .empty, noon, first)!
        XCTAssertEqual(round.mode, .new)
        XCTAssertEqual(round.topic.topic, "Apples")
        XCTAssertEqual(round.cards.map(\.id), ["A3", "A1", "A2", "A4"])
        XCTAssertEqual(round.question?.topic, "Apples")
    }
    func testRightAndSureMovesOn() {
        let round = nextRound(roundPack, roundBank, play(.empty, true, true, noon), noon, first)!
        XCTAssertEqual(round.topic.topic, "Pears"); XCTAssertEqual(round.mode, .new)
    }
    func testUnsureGivesAnotherAngleAndADifferentQuestion() {
        let study = play(.empty, true, false, noon)
        let round = nextRound(roundPack, roundBank, study, noon, first)!
        XCTAssertEqual(round.topic.topic, "Apples"); XCTAssertEqual(round.mode, .angle)
        XCTAssertEqual(round.cards.map(\.id), ["A5", "A7"])
        XCTAssertNotEqual(round.question?.id, study.results[0].questionId)
    }
    func testAnglesRotateToUnseenCards() {
        var study = play(.empty, false, true, noon)
        XCTAssertEqual(nextRound(roundPack, roundBank, study, noon, first)!.cards.map(\.id), ["A5", "A7"])
        study = play(study, true, false, noon + 1)
        XCTAssertEqual(nextRound(roundPack, roundBank, study, noon + 2, first)!.cards.map(\.id), ["A6", "A8"])
    }
    func testTwoWrongMakesWeakAndMovesOn() {
        let study = play(play(.empty, false, true, noon), false, true, noon + 1)
        XCTAssertEqual(topicState(study, "Apples", noon + 2), .weak)
        XCTAssertEqual(nextRound(roundPack, roundBank, study, noon + 2, first)!.topic.topic, "Pears")
    }
    func testKnownTopicIsDueAfterThreeDaysAsReview() {
        let study = play(.empty, true, true, noon)
        XCTAssertEqual(topicState(study, "Apples", noon + 2 * day), .known)
        XCTAssertEqual(topicState(study, "Apples", noon + 3 * day), .due)
        let round = nextRound(roundPack, roundBank, study, noon + 3 * day, first)!
        XCTAssertEqual(round.topic.topic, "Apples"); XCTAssertEqual(round.mode, .review)
        XCTAssertEqual(round.cards.map(\.id), ["A3", "A4"])
    }
    func testWeakComesBackLast() {
        var study = play(play(.empty, false, true, noon), false, true, noon + 1)
        study = play(study, true, true, noon + 2)
        XCTAssertEqual(nextRound(roundPack, roundBank, study, noon + 3, first)!.topic.topic, "Apples")
    }
    func testNothingWhenAllKnown() {
        let study = play(play(.empty, true, true, noon), true, true, noon + 1)
        XCTAssertNil(nextRound(roundPack, roundBank, study, noon + 2, first))
    }
    func testTopicWithoutQuestionsIsLeftOut() {
        var pearsOnly = roundBank; pearsOnly.questions = roundBank.questions.filter { $0.topic == "Pears" }
        XCTAssertEqual(nextRound(roundPack, pearsOnly, .empty, noon, first)!.topic.topic, "Pears")
    }
    func testNoBankNoQuestion() {
        XCTAssertNil(nextRound(roundPack, nil, .empty, noon, first)!.question)
    }
    func testPickCheckFreshThenOldest() {
        XCTAssertEqual(pickCheck(roundBank, roundPack.topics[0], play(.empty, true, false, noon), first)?.id, "Apples1")
        var study = Study.empty
        for i in 0..<3 { study = play(study, true, false, noon + i) }
        XCTAssertEqual(pickCheck(roundBank, roundPack.topics[0], study, first)?.id, "Apples0")
        var none = roundBank; none.questions = []
        XCTAssertNil(pickCheck(none, roundPack.topics[0], .empty))
    }
    func testRoundsTodayByLocalDay() {
        let study = play(play(.empty, true, true, noon - day), true, false, noon)
        XCTAssertEqual(roundsToday(study, noon), 1)
        XCTAssertEqual(roundsToday(study, local(5, 23, 59)), 1)
        XCTAssertEqual(roundsToday(study, local(6, 0, 1)), 0)
    }
}

// MARK: Map

private let u1 = "Study Unit 1: One", u2 = "Study Unit 2: Two", u3 = "Study Unit 3: Three"
private func many(_ section: String, _ unit: String, _ topic: String) -> [Question] {
    (0..<8).map { Question(id: "\(topic)-\($0)", section: section, topic: topic, unit: unit, text: "\(topic) \($0)?", options: ["A", "B"], answer: 0, explanation: ".") }
}
private let mapBank = Bank(name: "CIA Part 2", sections: [Section(name: "Alpha", weight: 3), Section(name: "Beta", weight: 1)],
                           questions: many("Alpha", u1, "T1") + many("Alpha", u1, "T2") + many("Alpha", u2, "T3") + many("Beta", u3, "T4"))
private func mapCards(_ p: String) -> [Card] {
    (1...8).map { i in Card(id: "\(p)\(i)", kind: [1, 2, 5, 6].contains(i) ? .explain : .pick, prompt: "?", choices: ["A", "B"], answer: 0, why: ".", angle: i > 4 ? true : nil) }
}
private let mapPack = Pack(subject: "CIA Part 2", topics: ["T1", "T2"].map { TopicPack(unit: u1, topic: $0, cards: mapCards($0)) })
private let nodes = buildMap(mapBank, mapPack)
private func node(_ id: String) -> MapNode { nodes.first { $0.id == id }! }
private func playStage(_ study: Study, _ id: String, _ right: Bool, _ sure: Bool, _ at: Millis) -> Study {
    let round = stageRound(node(id).topic!, mapBank, study, at, first)
    return finishRound(study, round, CheckResult(topic: round.topic.topic, questionId: round.question!.id, right: right, sure: sure, at: at))
}
private func sit(_ study: Study, _ id: String, _ right: Bool, _ at: Millis) -> Study {
    let qs = pickExam(mapBank, node(id), study, first)
    return finishExam(study, ExamResult(id: id, at: at, answers: qs.map { ExamAnswer(id: $0.id, topic: $0.topic, right: right) }))
}

final class MapTests: XCTestCase {
    func testShape() {
        XCTAssertEqual(nodes.map { "\($0.world):\($0.kind.rawValue):\($0.number)" }, [
            "0:stage:1", "0:stage:2", "0:boss:3", "0:stage:4", "0:boss:5", "0:tower:6",
            "1:stage:1", "1:boss:2", "1:tower:3", "1:castle:4",
        ])
    }
    func testPlayable() {
        XCTAssertEqual(nodes.filter(\.playable).map(\.id), ["stage:\(u1)\nT1", "stage:\(u1)\nT2", "boss:\(u1)"])
        var full = mapPack; full.topics.append(TopicPack(unit: u2, topic: "T3", cards: mapCards("T3")))
        XCTAssertTrue(buildMap(mapBank, full).filter(\.playable).map(\.id).contains("tower:Alpha"))
        XCTAssertEqual(buildMap(mapBank, full).first { $0.id == "castle" }?.playable, false)
    }
    func testWalking() {
        let s0 = statusOf(nodes, .empty, noon)
        XCTAssertEqual(s0["stage:\(u1)\nT1"]?.current, true)
        XCTAssertEqual(s0["stage:\(u1)\nT2"]?.unlocked, false)
        let passed = playStage(.empty, "stage:\(u1)\nT1", true, true, noon)
        XCTAssertEqual(statusOf(nodes, passed, noon)["stage:\(u1)\nT2"]?.current, true)
        let unsure = playStage(.empty, "stage:\(u1)\nT1", true, false, noon)
        XCTAssertEqual(statusOf(nodes, unsure, noon)["stage:\(u1)\nT2"]?.unlocked, false)
    }
    func testBossAndEnd() {
        var study = playStage(.empty, "stage:\(u1)\nT1", true, true, noon)
        study = playStage(study, "stage:\(u1)\nT2", true, true, noon + 1)
        XCTAssertEqual(statusOf(nodes, study, noon)["boss:\(u1)"]?.current, true)
        let failed = sit(study, "boss:\(u1)", false, noon + 2)
        XCTAssertEqual(statusOf(nodes, failed, noon)["boss:\(u1)"]?.current, true)
        study = sit(study, "boss:\(u1)", true, noon + 2)
        XCTAssertFalse(statusOf(nodes, study, noon).values.contains { $0.current })
    }
    func testStars() {
        var study = playStage(.empty, "stage:\(u1)\nT1", true, true, noon)
        study = playStage(study, "stage:\(u1)\nT2", false, true, noon + 1)
        study = playStage(study, "stage:\(u1)\nT2", true, true, noon + 2)
        var s = statusOf(nodes, study, noon + 3)
        XCTAssertEqual(s["stage:\(u1)\nT1"]?.stars, 2); XCTAssertEqual(s["stage:\(u1)\nT2"]?.stars, 1)
        XCTAssertEqual(s["stage:\(u1)\nT1"]?.due, false)
        XCTAssertEqual(statusOf(nodes, study, noon + 3 * day)["stage:\(u1)\nT1"]?.due, true)
        study = playStage(study, "stage:\(u1)\nT1", true, true, noon + 3 * day)
        s = statusOf(nodes, study, noon + 3 * day)
        XCTAssertEqual(s["stage:\(u1)\nT1"]?.stars, 3)
    }
    func testExams() {
        let boss = pickExam(mapBank, node("boss:\(u1)"), .empty, first)
        XCTAssertEqual(boss.count, 5)
        XCTAssertTrue(boss.allSatisfy { $0.unit == u1 })
        XCTAssertEqual(Set(boss.map(\.topic)), ["T1", "T2"])
        let after = finishExam(.empty, ExamResult(id: "boss:\(u1)", at: noon, answers: boss.map { ExamAnswer(id: $0.id, topic: $0.topic, right: false) }))
        let again = pickExam(mapBank, node("boss:\(u1)"), after, first)
        XCTAssertFalse(again.contains { q in boss.contains { $0.id == q.id } })
        XCTAssertEqual(pickExam(mapBank, node("tower:Alpha"), .empty, first).count, 10)
        let castle = pickExam(mapBank, node("castle"), .empty, first)
        XCTAssertEqual(castle.count, 32)
        XCTAssertEqual(castle.filter { $0.section == "Beta" }.count, 8)
    }
    func testPassMarks() {
        func result(_ id: String, _ right: Int, _ total: Int) -> ExamResult {
            ExamResult(id: id, at: 0, answers: (0..<total).map { ExamAnswer(id: "\($0)", topic: "T1", right: $0 < right) })
        }
        XCTAssertTrue(examPasses(result("boss:\(u1)", 4, 5))); XCTAssertFalse(examPasses(result("boss:\(u1)", 3, 5)))
        XCTAssertTrue(examPasses(result("castle", 75, 100))); XCTAssertFalse(examPasses(result("castle", 74, 100)))
    }
    func testReplayKnownStageIsReview() {
        let study = playStage(.empty, "stage:\(u1)\nT1", true, true, noon)
        let round = stageRound(node("stage:\(u1)\nT1").topic!, mapBank, study, noon + 1, first)
        XCTAssertEqual(round.mode, .review); XCTAssertEqual(round.cards.count, 2)
    }
}

// MARK: Packs and files

final class FileTests: XCTestCase {
    private func packJSON(_ cards: [Card], subject: String = "Test") -> Data {
        try! JSONEncoder().encode(Pack(subject: subject, topics: [TopicPack(unit: unit1, topic: "Apples", cards: cards)]))
    }

    func testGoodPackOpens() {
        guard case .pack(let p) = readPackFile(packJSON(roundCards("A"))) else { return XCTFail("did not open") }
        XCTAssertEqual(p.topics.count, 1)
    }
    func testNotAPack() {
        XCTAssertEqual(readPackFile(Data("{\"x\":1}".utf8)), .problem("That is not a study pack."))
        XCTAssertEqual(readPackFile(Data("nope".utf8)), .problem("That is not a study pack."))
    }
    func testMissingCardsIsNamed() {
        let short = Array(roundCards("A").filter { $0.id != "A1" })
        XCTAssertEqual(readPackFile(packJSON(short)), .problem("Apples: needs 2 explanations, has 1"))
    }
    func testMythChoices() {
        var cards = roundCards("A"); cards[0].kind = .myth
        XCTAssertEqual(readPackFile(packJSON(cards)), .problem("A3: a myth card's choices are Myth, Fact"))
    }
    func testDrawings() {
        XCTAssertTrue(isPlainDrawing("<svg viewBox=\"0 0 10 10\"><circle r=\"4\" fill=\"url(#g)\"/></svg>"))
        XCTAssertFalse(isPlainDrawing("<svg><script>alert(1)</script></svg>"))
        XCTAssertFalse(isPlainDrawing("<svg><rect onclick=\"x()\"/></svg>"))
        XCTAssertFalse(isPlainDrawing("<svg><image href=\"https://x.com/a.png\"/></svg>"))
        XCTAssertFalse(isPlainDrawing("<svg><style>@import url(x)</style></svg>"))
        XCTAssertFalse(isPlainDrawing("<svg><animate attributeName=\"x\"/></svg>"))
        XCTAssertFalse(isPlainDrawing("<svg></svg><svg></svg>"))
        var card = roundCards("A")[1]; card.image = "<svg><circle r=\"1\"/></svg>"
        XCTAssertNotNil(cardImage(card))
        card.kind = .pick
        XCTAssertNil(cardImage(card))
    }
    func testListOfPacksMustShareSubject() {
        let a = Pack(subject: "A", topics: [TopicPack(unit: unit1, topic: "Apples", cards: roundCards("A"))])
        let b = Pack(subject: "B", topics: [TopicPack(unit: unit1, topic: "Pears", cards: roundCards("P"))])
        XCTAssertEqual(readPackFile(try! JSONEncoder().encode([a, b])), .problem("Every pack in the file must be the same subject."))
    }
    func testProgressRoundTripAndMerge() {
        let study = play(play(.empty, true, true, noon), false, true, noon + 1)
        let read = readProgressFile(progressFile(study, noon))
        XCTAssertEqual(read, study)
        XCTAssertNil(readProgressFile(Data("{\"format\":\"other\",\"schemaVersion\":1}".utf8)))
        let merged = mergeStudy(.empty, study)
        XCTAssertEqual(merged.results, study.results)
        XCTAssertEqual(mergeStudy(merged, study), merged)
    }
    func testWebBackupWithoutExamsStillReads() {
        let json = #"{"format":"study-studio-progress","schemaVersion":1,"exportedAt":"2026-12-05T09:00:00.000Z","study":{"results":[{"topic":"Apples","questionId":"Apples0","right":true,"sure":true,"at":1796461200000}],"shown":["A3"]}}"#
        let study = readProgressFile(Data(json.utf8))
        XCTAssertEqual(study?.results.count, 1)
        XCTAssertEqual(study?.exams, [])
    }
    func testQuestionFile() {
        let json = #"{"app":"test-prep-studio","version":1,"bank":{"name":"CIA Part 2","sections":[{"name":"Supervision","weight":10}],"questions":[{"id":"q1","section":"Supervision","topic":"T","unit":"Study Unit 16: X","text":"?","options":["A","B"],"answer":1,"explanation":"."}]},"progress":{"version":1,"attempts":[],"current":null,"last":null,"settings":{"setSize":10,"mix":"exam","topics":[],"dailyGoal":50,"target":0.8}}}"#
        let bank = readQuestionFile(Data(json.utf8))
        XCTAssertEqual(bank?.sections.first?.name, "Engagement Supervision and Communication")
        XCTAssertEqual(bank?.questions.first?.section, "Engagement Supervision and Communication")
        XCTAssertNil(readQuestionFile(Data("{}".utf8)))
    }
    func testQuotas() {
        XCTAssertEqual(quotas([3, 1], [24, 8], 100, first), [24, 8])
        XCTAssertEqual(quotas([1, 1], [10, 10], 4, first), [2, 2])
        XCTAssertEqual(quotas([1, 1], [1, 10], 4, first), [1, 3])
    }
}
