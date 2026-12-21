import Foundation
import XCTest
#if os(macOS)
import UserNotifications
#endif
#if canImport(StudyCore)
@testable import StudyCore
#else
@testable import StudyStudio
#endif

// Ported from the web app's Vitest suite (test/rounds, map, pack, progress-file), so both apps behave the same.

private let day: Millis = 86_400_000
private let noon: Millis = {
    var c = DateComponents(); c.year = 2026; c.month = 12; c.day = 5; c.hour = 12
    return Int(Calendar.study.date(from: c)!.timeIntervalSince1970 * 1000)
}()
private func local(_ d: Int, _ h: Int, _ m: Int) -> Millis {
    var c = DateComponents(); c.year = 2026; c.month = 12; c.day = d; c.hour = h; c.minute = m
    return Int(Calendar.study.date(from: c)!.timeIntervalSince1970 * 1000)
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
        XCTAssertEqual(topicState(study, roundPack.topics[0], noon + 2), .weak)
        XCTAssertEqual(nextRound(roundPack, roundBank, study, noon + 2, first)!.topic.topic, "Pears")
    }
    func testKnownTopicIsDueAfterThreeDaysAsReview() {
        let study = play(.empty, true, true, noon)
        XCTAssertEqual(topicState(study, roundPack.topics[0], noon + 2 * day), .known)
        XCTAssertEqual(topicState(study, roundPack.topics[0], noon + 3 * day), .due)
        let round = nextRound(roundPack, roundBank, study, noon + 3 * day, first)!
        XCTAssertEqual(round.topic.topic, "Apples"); XCTAssertEqual(round.mode, .review)
        // Reviews draw from every question card, least seen first
        XCTAssertEqual(round.cards.map(\.id), ["A7", "A8"])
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
    return finishExam(study, ExamResult(id: id, at: at, answers: qs.map { ExamAnswer(id: $0.id, topic: $0.topic, unit: $0.unit, right: right) }))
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
        // A castle needs its full 100 questions; a shortened one is declined
        XCTAssertEqual(pickExam(mapBank, node("castle"), .empty, first), [])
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

// MARK: Ported from the web app's tests for PR #11 (map recommendations, subjects, merges)

final class RecommendationTests: XCTestCase {
    let firstStage = "stage:\(u1)\nT1", secondStage = "stage:\(u1)\nT2"
    let due = noon + 3 * day
    var pass: Study { playStage(.empty, "stage:\(u1)\nT1", true, true, noon) }

    func testDueFailedAndUnsureReviewsKeepStarsAndAccess() {
        XCTAssertEqual(statusOf(nodes, pass, due)[firstStage]?.current, true)
        XCTAssertEqual(statusOf(nodes, pass, due)[firstStage]?.due, true)
        for right in [false, true] {
            let failed = playStage(pass, firstStage, right, false, due)
            let later = due + 90 * day
            let st = statusOf(nodes, failed, later)
            XCTAssertEqual(st[firstStage]?.current, true)
            XCTAssertEqual(st[firstStage]?.passed, true)
            XCTAssertEqual(st[firstStage]?.stars, 2)
            XCTAssertEqual(st[firstStage]?.needsReview, true)
            XCTAssertEqual(st[secondStage]?.unlocked, true)
            XCTAssertEqual(nextRound(mapPack, mapBank, failed, later)?.topic.topic, "T1")
            let fixed = playStage(failed, firstStage, true, true, later)
            XCTAssertEqual(statusOf(nodes, fixed, later)[firstStage]?.needsReview, false)
            XCTAssertEqual(statusOf(nodes, fixed, later)[firstStage]?.stars, 3)
            XCTAssertEqual(statusOf(nodes, fixed, later)[secondStage]?.current, true)
        }
    }

    func testNextTopicOpensAfterTwoMissesButTheBossWaits() {
        let failed = playStage(playStage(.empty, firstStage, false, true, noon), firstStage, false, true, noon + 1)
        XCTAssertEqual(statusOf(nodes, failed, noon + 2)[secondStage]?.current, true)
        XCTAssertEqual(nextRound(mapPack, mapBank, failed, noon + 2)?.topic.topic, "T2")
        let after = playStage(failed, secondStage, true, true, noon + 3)
        XCTAssertEqual(statusOf(nodes, after, noon + 4)[firstStage]?.weak, true)
        XCTAssertEqual(statusOf(nodes, after, noon + 4)[firstStage]?.current, true)
        XCTAssertEqual(statusOf(nodes, after, noon + 4)["boss:\(u1)"]?.unlocked, false)
    }

    func testFailedBossStaysOpenAndItsMissedTopicComesFirst() {
        var study = playStage(.empty, firstStage, true, true, noon)
        study = playStage(study, secondStage, true, true, noon + 1)
        study = sit(study, "boss:\(u1)", false, noon + 2)
        let st = statusOf(nodes, study, noon)
        XCTAssertEqual(st["boss:\(u1)"]?.current, false)
        XCTAssertEqual(st["boss:\(u1)"]?.unlocked, true)
        XCTAssertEqual(st.values.filter { $0.current && $0.needsReview }.count, 1)
    }

    func testAMissOnAPassedExamComesBack() {
        let result = finishExam(pass, ExamResult(id: "boss:\(u1)", at: noon + 1, answers: (1...5).map {
            ExamAnswer(id: "T1-\($0)", topic: "T1", unit: u1, right: $0 != 1)
        }))
        XCTAssertEqual(statusOf(nodes, result, noon + 2)[firstStage]?.current, true)
        XCTAssertEqual(statusOf(nodes, result, noon + 2)[firstStage]?.needsReview, true)
        let review = stageRound(mapPack.topics[0], mapBank, result, noon + 2, first)
        XCTAssertEqual(review.mode, .angle)
        XCTAssertEqual(review.question?.id, "T1-6")
    }

    func testSubjectsStayApart() {
        let study = pass
        let demo = progressFile(study, noon, subject: "demo")
        XCTAssertEqual(readProgressFile(demo, subject: "demo"), study)
        XCTAssertNil(readProgressFile(demo))
        XCTAssertNil(readProgressFile(progressFile(study, noon), subject: "demo"))
        let legacy = #"{"format":"study-studio-progress","schemaVersion":1,"study":{"results":[],"shown":[]}}"#
        XCTAssertEqual(readProgressFile(Data(legacy.utf8)), .empty)
        XCTAssertNil(readProgressFile(Data(legacy.utf8), subject: "demo"))
        let null = #"{"format":"study-studio-progress","schemaVersion":1,"subject":null,"study":{"results":[],"shown":[]}}"#
        XCTAssertNil(readProgressFile(Data(null.utf8)))
    }

    func testLegacyCardHistoriesMergeLikeTheWeb() {
        let older = Study(shown: ["a", "b", "a", "c", "b"])
        let newer = Study(shown: older.shown + ["c", "a"])
        XCTAssertEqual(mergeStudy(.empty, older), older)
        XCTAssertEqual(mergeStudy(older, newer), newer)
        XCTAssertEqual(mergeStudy(newer, older), newer)
        let other = Study(shown: ["b", "a", "d", "a"])
        let merged = mergeStudy(newer, other)
        XCTAssertEqual(merged.shown, ["a", "b", "a", "d", "c", "b", "c", "a"])
        XCTAssertEqual(mergeStudy(other, newer), merged)
        XCTAssertEqual(mergeStudy(merged, other), merged)
    }

    func testAnOlderFileWithoutUnitsDoesNotDoubleAnswers() {
        // An answer saved by an older version: no unit and no card list, on this device and in the folder
        var old = pass
        old.results = old.results.map { var r = $0; r.unit = nil; r.shown = nil; return r }
        old.shown = []
        let mine = resolveUnits(old, mapBank)
        XCTAssertEqual(mergeStudy(mine, resolveUnits(old, mapBank)).results.count, 1)
        // Without resolving first, the same answer would be counted twice
        XCTAssertEqual(mergeStudy(mine, old).results.count, 2)
    }

    func testSameMillisecondAnswersOnTwoDevicesBothStay() {
        let r = CheckResult(topic: "Apples", questionId: "q1", right: true, sure: true, at: 1000)
        let a = Study(results: [r]), b = Study(results: [CheckResult(topic: "Apples", questionId: "q1", right: false, sure: true, at: 1000)])
        let merged = mergeStudy(a, b)
        XCTAssertEqual(merged.results.count, 2)
        XCTAssertEqual(mergeStudy(b, a), merged)
        XCTAssertEqual(mergeStudy(merged, b), merged)
        var x = r; x.eventId = String(repeating: "a", count: 32)
        var y = r; y.eventId = String(repeating: "b", count: 32)
        XCTAssertEqual(mergeStudy(Study(results: [x]), Study(results: [y])).results.count, 2)
        XCTAssertEqual(mergeStudy(Study(results: [x]), Study(results: [x])).results.count, 1)
    }
}

// MARK: Fill-the-blank pictures (same cases as test/blanks.test.ts)

private func drawing(_ a: String, _ b: String) -> String {
    ##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 80">"##
        + ##"<text x="10" y="20">Plant <tspan font-weight="900" fill="#2fb35b">"## + a + "</tspan> first</text>"
        + ##"<text x="10" y="50">then <tspan font-weight="900" fill="#e8870e">"## + b + "</tspan> daily</text></svg>"
}
private func explainCard(_ id: String, _ image: String? = nil) -> Card {
    Card(id: id, kind: .explain, prompt: "Idea \(id)", choices: ["Got it", "Say more"], answer: 0, why: "", image: image)
}
private func askCard(_ id: String, _ angle: Bool = false) -> Card {
    Card(id: id, kind: .pick, prompt: "Question \(id)", choices: ["a", "b", "c"], answer: 0, why: "Because.", angle: angle)
}
private let garden = TopicPack(unit: "Study Unit 1: Garden", topic: "Seeds", cards: [
    askCard("g1"), explainCard("e1", drawing("seeds", "water")), explainCard("e2", drawing("light", "soil")), askCard("g2"),
    askCard("a1", true), askCard("a2", true),
])

final class BlankTests: XCTestCase {
    func testKeywords() {
        XCTAssertEqual(keywords(drawing("seeds", "water")), ["seeds", "water"])
        XCTAssertEqual(keywords(drawing("Seeds", "seeds")), ["Seeds"])
        XCTAssertEqual(keywords(drawing("§", "water")), ["water"])
    }

    func testOneWordHidden() {
        let out = blankDrawing(drawing("seeds", "water"), "water")
        XCTAssertTrue(out.contains(">_____</tspan>"))
        XCTAssertTrue(out.contains(">seeds</tspan>"))
        XCTAssertNotNil(cardImage(Card(id: "x#blank", kind: .pick, prompt: "", choices: [], answer: 0, why: "", image: out)))
        XCTAssertNil(cardImage(Card(id: "x", kind: .pick, prompt: "", choices: [], answer: 0, why: "", image: out)))
    }

    func testStableQuestion() {
        let card = blankCard(garden, garden.cards[1])!
        XCTAssertEqual(card.id, "e1#blank")
        let word = ["seeds", "water"][Int(stableHash("e1") % 2)]
        XCTAssertEqual(card.choices[card.answer], word)
        XCTAssertEqual(Set(card.choices).count, 3)
        XCTAssertTrue(card.choices.filter { $0 != word }.allSatisfy { $0 == "light" || $0 == "soil" })
        XCTAssertEqual(blankCard(garden, garden.cards[1]), card)
        // FNV-1a gives the same numbers as JavaScript's Math.imul version
        XCTAssertEqual(stableHash(""), 2_166_136_261)
        XCTAssertEqual(stableHash("a"), 3_826_002_220)
    }

    func testTooFewWordsAndUnseen() {
        let lonely = TopicPack(unit: "U", topic: "T", cards: [explainCard("e1", drawing("seeds", "water")), explainCard("e3")])
        XCTAssertNil(blankCard(lonely, lonely.cards[0]))
        XCTAssertEqual(seenBlanks(garden, []), [])
        XCTAssertEqual(seenBlanks(garden, ["e2"]).map(\.id), ["e2#blank"])
    }

    func testReviewEndsWithAPicture() {
        let at: Millis = 1_768_003_200_000
        let study = Study(results: [CheckResult(topic: "Seeds", questionId: "q1", unit: garden.unit,
                                                shown: ["g1", "e1", "e2", "g2"], right: true, sure: true, at: at - 1000)],
                          shown: ["g1", "e1", "e2", "g2"])
        let round = stageRound(garden, nil, study, at)
        XCTAssertEqual(round.mode, .review)
        XCTAssertTrue(round.cards.last!.isBlank)
        XCTAssertFalse(stageRound(garden, nil, .empty, at).cards.contains { $0.isBlank })
    }
}

// MARK: Reminder, widget and reading aloud

final class DeviceTests: XCTestCase {
    private func date(_ d: Int, _ h: Int, _ m: Int = 0) -> Date { Date(timeIntervalSince1970: Double(local(d, h, m)) / 1000) }

    func testReminderDates() {
        let seven = 19 * 60
        XCTAssertEqual(reminderDates(date(5, 12), minutes: seven, answeredToday: false), (5...11).map { date($0, 19) })
        XCTAssertEqual(reminderDates(date(5, 12), minutes: seven, answeredToday: true), (6...12).map { date($0, 19) })
        XCTAssertEqual(reminderDates(date(5, 19), minutes: seven, answeredToday: false), (6...12).map { date($0, 19) })
        XCTAssertEqual(reminderDates(date(5, 23, 59), minutes: 0, answeredToday: true).first, date(7, 0) - 86_400)
        // A clock change moves the hour, not the chosen time
        var paris = Calendar(identifier: .gregorian)
        paris.timeZone = TimeZone(identifier: "Europe/Paris")!
        let before = paris.date(from: DateComponents(year: 2026, month: 3, day: 27, hour: 12))!
        let dates = reminderDates(before, minutes: 2 * 60 + 30, answeredToday: false, paris)
        XCTAssertEqual(dates.count, 7)
        XCTAssertEqual(dates.map { paris.component(.day, from: $0) }, [28, 29, 30, 31, 1, 2, 3])
        XCTAssertEqual(Set(dates.dropFirst(2).map { paris.component(.hour, from: $0) }), [2])
    }

    /// Day numbers, reminders and the widget's midnights must not depend on the calendar the device shows. This checks the calendar
    /// of its own process; the test below runs it again on the others.
    func testDaysOnAnyCalendar() {
        if let wanted = ProcessInfo.processInfo.environment["WANTED_CALENDAR"] { XCTAssertEqual("\(Calendar.current.identifier)", wanted) }
        var utc = Calendar(identifier: .gregorian)
        utc.timeZone = .current
        let start = utc.date(from: DateComponents(year: 2026, month: 12, day: 21, hour: 12))!
        XCTAssertEqual(dayOf(Int(start.timeIntervalSince1970 * 1000)), 20_808, "on \(Calendar.current.identifier)")
        let days = (0...400).map { dayOf(Int(utc.date(byAdding: .day, value: $0, to: start)!.timeIntervalSince1970 * 1000)) }
        XCTAssertEqual(zip(days, days.dropFirst()).filter { $1 - $0 != 1 }.count, 0, "wrong steps on \(Calendar.current.identifier)")
        guard days.allSatisfy({ $0 >= 0 }) else { return XCTFail("a reminder text would crash") }
        let expected = (0..<7).map { utc.date(byAdding: .day, value: $0, to: start)! + 7 * 3600 }
        XCTAssertEqual(reminderDates(start, minutes: 19 * 60, answeredToday: false), expected)
        XCTAssertEqual(Set(expected.map(reminderText)).count, 7)
        for id in [Calendar.Identifier.gregorian, .islamicUmmAlQura, .japanese, .buddhist] {
            var other = Calendar(identifier: id)
            other.timeZone = .current
            XCTAssertEqual(reminderDates(start, minutes: 19 * 60, answeredToday: false, other), expected, "\(id)")
        }
        let snap = snapshot(.empty, Int(start.timeIntervalSince1970 * 1000))
        XCTAssertEqual(snap.days.map(\.date.year), Array(repeating: 2026, count: 8), "the widget and the app agree on the calendar")
        XCTAssertEqual(snap.days.map(\.start), (0...7).map { utc.date(byAdding: .day, value: $0, to: start)! - 12 * 3600 })
    }

#if os(macOS)
    /// By hand: xcrun xctest -AppleLocale ar_SA@calendar=islamic-umalqura -XCTest StudyCoreTests.DeviceTests/testDaysOnAnyCalendar .build/debug/StudyCoreTests.xctest
    func testDaysOnOtherCalendars() throws {
        for (locale, name) in [("en_US", "gregorian"), ("ar_SA@calendar=islamic-umalqura", "islamic-umalqura"),
                               ("ja_JP@calendar=japanese", "japanese"), ("th_TH@calendar=buddhist", "buddhist")] {
            let run = Process(), out = Pipe()
            run.executableURL = URL(fileURLWithPath: "/usr/bin/xcrun")
            run.arguments = ["xctest", "-AppleLocale", locale, "-XCTest", "StudyCoreTests.DeviceTests/testDaysOnAnyCalendar",
                             Bundle(for: Self.self).bundlePath]
            run.environment = ProcessInfo.processInfo.environment.merging(["WANTED_CALENDAR": name]) { $1 }
            run.standardOutput = out
            run.standardError = out
            try run.run()
            let text = String(decoding: out.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
            run.waitUntilExit()
            XCTAssertTrue(run.terminationStatus == 0 && text.contains("Executed 1 test, with 0 failures"), "\(name): \(text.suffix(900))")
        }
    }

    /// The real trigger: set for 7 in the evening in Tokyo, it still means 7 in the evening after a flight to New York.
    func testReminderKeepsItsHourAbroad() throws {
        let before = getenv("TZ").map { String(cString: $0) }
        defer { useZone(before) }
        var tokyo = Calendar(identifier: .gregorian), york = tokyo
        tokyo.timeZone = TimeZone(identifier: "Asia/Tokyo")!
        york.timeZone = TimeZone(identifier: "America/New_York")!
        useZone("Asia/Tokyo")
        let seven = tokyo.date(bySettingHour: 19, minute: 0, second: 0, of: .now + 3 * 86_400)!
        let trigger = UNCalendarNotificationTrigger(dateMatching: reminderWhen(seven), repeats: false)
        XCTAssertEqual(trigger.nextTriggerDate(), seven)
        let kept = try XCTUnwrap(NSKeyedUnarchiver.unarchivedObject(ofClass: UNCalendarNotificationTrigger.self,
            from: NSKeyedArchiver.archivedData(withRootObject: trigger, requiringSecureCoding: true)))
        useZone("America/New_York")
        for t in [trigger, kept] {
            let next = try XCTUnwrap(t.nextTriggerDate())
            XCTAssertEqual(york.dateComponents([.month, .day, .hour, .minute], from: next), tokyo.dateComponents([.month, .day, .hour, .minute], from: seven))
        }
    }
#endif

    func testTapGate() {
        let start = ContinuousClock.now
        var gate = TapGate()
        XCTAssertTrue(gate.pass(start), "the first tap")
        XCTAssertFalse(gate.pass(start + .milliseconds(120)), "the second half of a double tap")
        XCTAssertFalse(gate.pass(start + .milliseconds(400)))
        XCTAssertTrue(gate.pass(start + .milliseconds(510)), "dropped taps do not hold it longer")
    }

    /// A trip to another time zone while the app is open
    func testDaysFollowTheTimeZone() {
        let before = getenv("TZ").map { String(cString: $0) }
        defer { useZone(before) }
        let at = 1_797_811_200_000 // 21 December 2026, 00:00 UTC
        useZone("Asia/Tokyo")
        XCTAssertEqual(dayOf(at), 20_808)
        useZone("America/New_York")
        XCTAssertEqual(dayOf(at), 20_807)
    }

    func testSameSittingFromTwoDevicesCountsOnce() {
        let sitting = ExamResult(eventId: "e1", id: "boss:u", at: noon, answers: [ExamAnswer(id: "q", topic: "t", unit: "u", right: true)])
        let once = finishExam(.empty, sitting)
        XCTAssertEqual(once.exams.count, 1)
        XCTAssertEqual(mergeStudy(once, once).exams.count, 1, "the same sitting from another device")
    }

    func testReminderTextsRotate() {
        XCTAssertEqual(Set((5...11).map { reminderText(date($0, 19)) }).count, 7)
    }

    func testSnapshotTurnsOver() throws {
        var s = Study.empty
        s.results = [3, 4, 5, 5].map { CheckResult(topic: "t", questionId: "q", right: true, sure: true, at: local($0, 9, 0)) }
        let snap = snapshot(s, noon)
        XCTAssertEqual(snap.days.count, 8)
        XCTAssertEqual(snap.day(at: date(5, 23, 59)).done, 2)
        XCTAssertEqual(snap.day(at: date(6, 0)).done, 0)
        for d in 5...12 {
            let day = snap.day(at: date(d, 15)), live = studyDays(s, local(d, 15, 0))
            XCTAssertEqual([day.days, day.rests], [live.days, live.rests], "day \(d)")
        }
        // Past the last day the counts still hold
        XCTAssertEqual(snap.day(at: date(25, 9)).days, studyDays(s, local(25, 9, 0)).days)
        XCTAssertEqual(try JSONDecoder().decode(Snapshot.self, from: JSONEncoder().encode(snap)), snap)
        // The friend is not part of the record: the app adds it, and a snapshot from before the choice shows the red panda
        XCTAssertNil(snap.friend)
        let old = #"{"days":[{"date":{"year":2026,"month":12,"day":21},"done":2,"days":3,"rests":1}]}"#
        let read = try JSONDecoder().decode(Snapshot.self, from: Data(old.utf8))
        XCTAssertEqual(read.days[0].done, 2)
        XCTAssertEqual(Friend.of(read.friend), .panda)
        var chosen = snap
        chosen.friend = Friend.fox.rawValue
        XCTAssertEqual(Friend.of(try JSONDecoder().decode(Snapshot.self, from: JSONEncoder().encode(chosen)).friend), .fox)
        XCTAssertEqual(Snapshot.empty.rests, studyDays(.empty, noon).rests)
        XCTAssertEqual(Snapshot.goal, dailyGoal)
    }

    func testFriendChoice() {
        XCTAssertEqual(Friend.of(nil), .panda)
        XCTAssertEqual(Friend.of(""), .panda)
        XCTAssertEqual(Friend.of("dragon"), .panda)
        XCTAssertEqual(Friend.allCases.map(\.rawValue), ["panda", "kid", "fox", "penguin"], "the web app saves the same names")
        for friend in Friend.allCases { XCTAssertEqual(Friend.of(friend.rawValue), friend) }
        XCTAssertEqual(Friend.fox.picture(.happy), "friend-fox-happy")
        // Each face is its own drawing
        let assets = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("StudyStudio/Assets.xcassets")
        let faces = Friend.allCases.flatMap { f in [Friend.Mood.smile, .think, .happy].map { f.picture($0) } }
            .compactMap { try? Data(contentsOf: assets.appendingPathComponent("\($0).imageset/\($0).svg")) }
        XCTAssertEqual(faces.count, 12)
        XCTAssertEqual(Set(faces).count, 12)
    }

    func testSpokenText() {
        let card = Card(id: "c#blank", kind: .pick, prompt: "Which word?", choices: ["mean", "range"], answer: 0, why: ".",
                        image: #"<svg xmlns="http://www.w3.org/2000/svg"><text>Data</text><text>The <tspan>_____</tspan> &amp; more</text></svg>"#)
        XCTAssertEqual(spokenCard(card), "Which word? The blank & more A. mean. B. range")
        XCTAssertEqual(spokenCard(Card(id: "e", kind: .explain, prompt: "An idea.", choices: ["Got it", "Say more"], answer: 0, why: ".")), "An idea.")
        XCTAssertEqual(spokenQuestion(question("Apples", 0)), "? A. A. B. B")
    }
}
