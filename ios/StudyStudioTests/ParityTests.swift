import Foundation
import XCTest
#if canImport(StudyCore)
@testable import StudyCore
#else
@testable import StudyStudio
#endif

/// Moves the device to a time zone, or back to its own with nil
func useZone(_ name: String?) {
    if let name { setenv("TZ", name, 1) } else { unsetenv("TZ") }
    tzset()
    NSTimeZone.resetSystemTimeZone()
}

/// Compares the Swift engine with the web engine on 40 generated study histories (Fixtures/parity.json, written by
/// scripts/ios-data.ts from the original Statistics and Physics courses).
final class ParityTests: XCTestCase {
    // Calendar days are local, and the fixture was written in UTC, so these tests run in UTC on any machine
    private static let home = getenv("TZ").map { String(cString: $0) }
    override class func setUp() {
        _ = home
        useZone("UTC")
    }
    override class func tearDown() { useZone(home) }

    static let fixture: JSONValue = {
        let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("Fixtures/parity.json")
        let data = try! Data(contentsOf: url)
        return try! JSONDecoder().decode(JSONValue.self, from: data)
    }()

    var cases: [JSONValue] { Self.fixture["cases"]!.array! }

    func decode<T: Decodable>(_ v: JSONValue?, _ type: T.Type = T.self) -> T {
        try! JSONDecoder().decode(T.self, from: try! JSONEncoder().encode(v!))
    }

    func study(_ v: JSONValue?) -> Study { validateStudy(v)! }

    func tape(_ v: JSONValue?) -> Random {
        let numbers = v!.array!.map { $0.number! }
        var i = 0
        return {
            defer { i += 1 }
            return numbers[i % numbers.count]
        }
    }

    func millis(_ v: JSONValue?) -> Millis? { v?.number.map { Int($0) } }

    func course(_ c: JSONValue) -> (subject: String, bank: Bank, pack: Pack, now: Millis) {
        let built = BuiltIn.courses[c["course"]!.string!]!
        return (c["subject"]!.string!, built.bank, built.pack, millis(c["now"])!)
    }

    func testBuiltInCoursesLoad() {
        XCTAssertEqual(BuiltIn.courses.keys.sorted(), ["physics", "statistics"])
        for (_, c) in BuiltIn.courses {
            XCTAssertFalse(c.bank.questions.isEmpty)
            XCTAssertTrue(checkPack(c.pack).isEmpty, "\(checkPack(c.pack))")
        }
        XCTAssertGreaterThanOrEqual(scenarios.count, 12)
        XCTAssertEqual(caseReasons.count, 6)
    }

    func testValidationAndUnits() {
        for c in cases {
            let valid = validateStudy(c["raw"])
            XCTAssertEqual(valid, study(c["valid"]))
            let (_, bank, _, _) = course(c)
            XCTAssertEqual(resolveUnits(valid!, bank), study(c["resolved"]))
        }
        for bad in Self.fixture["invalid"]!.array! { XCTAssertNil(validateStudy(bad)) }
    }

    func testConceptProgress() {
        for (n, c) in cases.enumerated() {
            let (_, bank, pack, now) = course(c)
            let s = study(c["resolved"])
            for (t, expected) in zip(pack.topics, c["progress"]!.array!) {
                let ids = bank.questions.filter { $0.unit == t.unit && $0.topic == t.topic }.map(\.id)
                let p = conceptProgress(s, t, now, ids)
                let at = "case \(n) \(t.topic)"
                XCTAssertEqual(p.state.rawValue, expected["state"]!.string!, at)
                XCTAssertEqual(p.mastery.rawValue, expected["mastery"]!.string!, at)
                XCTAssertEqual(p.reason, expected["reason"]!.string!, at)
                XCTAssertEqual(p.attempts, Int(expected["attempts"]!.number!), at)
                XCTAssertEqual(p.correct, Int(expected["correct"]!.number!), at)
                XCTAssertEqual(p.unsure, Int(expected["unsure"]!.number!), at)
                XCTAssertEqual(p.misses, Int(expected["misses"]!.number!), at)
                XCTAssertEqual(p.distinct, Int(expected["distinct"]!.number!), at)
                XCTAssertEqual(p.delayed, expected["delayed"]!.bool!, at)
                XCTAssertEqual(p.dueAt, millis(expected["dueAt"]), at)
                XCTAssertEqual(p.independentAt, millis(expected["independentAt"]), at)
                XCTAssertEqual(p.reviewId, expected["reviewId"]!.string, at)
                XCTAssertEqual(p.avoidId, expected["avoidId"]!.string, at)
                if let r = expected["recall"]?.number { XCTAssertEqual(p.recall!, r, accuracy: 1e-9, at) } else { XCTAssertNil(p.recall, at) }
                if let pr = expected["priority"]?.number { XCTAssertEqual(p.priority, pr, accuracy: 1e-9, at) }
                else { XCTAssertEqual(p.priority, .infinity, at) }
            }
        }
    }

    func testMapAndStatus() {
        for (n, c) in cases.enumerated() {
            let (subject, bank, pack, now) = course(c)
            let nodes = buildMap(bank, pack, includeCastle: subject != personalSubject)
            let expected = c["map"]!.array!
            XCTAssertEqual(nodes.map(\.id), expected.map { $0["id"]!.string! }, "case \(n)")
            for (node, e) in zip(nodes, expected) {
                XCTAssertEqual(node.playable, e["playable"]!.bool!, node.id)
                XCTAssertEqual(node.checkIds, e["checkIds"]!.array?.map { $0.string! }, node.id)
                XCTAssertEqual(node.shortfall?.available, e["shortfall"]?["available"].flatMap { $0.number.map(Int.init) }, node.id)
            }
            let status = statusOf(nodes, study(c["resolved"]), now)
            for e in c["status"]!.array! {
                let id = e["id"]!.string!, st = status[id]!
                let at = "case \(n) \(id)"
                XCTAssertEqual(st.passed, e["passed"]!.bool!, at)
                XCTAssertEqual(st.stars, Int(e["stars"]!.number!), at)
                XCTAssertEqual(st.due, e["due"]!.bool!, at)
                XCTAssertEqual(st.needsReview, e["needsReview"]!.bool!, at)
                XCTAssertEqual(st.weak, e["weak"]!.bool!, at)
                XCTAssertEqual(st.unlocked, e["unlocked"]!.bool!, at)
                XCTAssertEqual(st.current, e["current"]!.bool!, at)
                XCTAssertEqual(st.progress?.mastery.rawValue, e["mastery"]!.string, at)
            }
        }
    }

    func testRoundsAndExams() {
        for (n, c) in cases.enumerated() {
            let (_, bank, pack, now) = course(c)
            let s = study(c["resolved"])
            for (t, e) in zip(pack.topics, c["rounds"]!.array!) {
                let round = stageRound(t, bank, s, now, tape(e["numbers"]))
                let at = "case \(n) \(t.topic)"
                XCTAssertEqual(round.mode.rawValue, e["mode"]!.string!, at)
                XCTAssertEqual(round.cards.map(\.id), e["cards"]!.array!.map { $0.string! }, at)
                XCTAssertEqual(round.question?.id, e["question"]!.string, at)
            }
            let nr = c["nextRound"]!
            let round = nextRound(pack, bank, s, now, tape(nr["numbers"]))
            XCTAssertEqual(round?.topic.topic, nr["topic"]!.string, "case \(n)")
            XCTAssertEqual(round?.cards.map(\.id) ?? [], nr["cards"]!.array!.map { $0.string! }, "case \(n)")
            let ex = c["exam"]!
            let node = buildMap(bank, pack).first { $0.id == ex["node"]!.string! }!
            XCTAssertEqual(pickExam(bank, node, s, tape(ex["numbers"])).map(\.id), ex["questions"]!.array!.map { $0.string! }, "case \(n)")
        }
    }

    func testGraphPlansAndCases() {
        for (n, c) in cases.enumerated() {
            let (subject, bank, pack, now) = course(c)
            let s = study(c["resolved"])
            let graph = buildGraph(subject, pack, bank, s, now)
            let expected = c["graph"]!.array!
            XCTAssertEqual(graph.nodes.count, expected.count)
            for (g, e) in zip(graph.nodes, expected) {
                let at = "case \(n) \(g.lesson.topic)"
                XCTAssertEqual(g.lesson.topic, e["topic"]!.string!, at)
                XCTAssertEqual(g.parents.map(\.lesson.topic), e["parents"]!.array!.map { $0.string! }, at)
                XCTAssertEqual(g.conflicts.map(\.lesson.topic), e["conflicts"]!.array!.map { $0.string! }, at)
                XCTAssertEqual(graph.foundation(g.lesson)?.lesson.topic, e["foundation"]!.string, at)
            }
            for focus in Focus.allCases {
                let plan = planFor(subject, pack, bank, s, now, focus)
                let e = c["plans"]![focus.rawValue]!.array!
                XCTAssertEqual(plan.map(\.topic.topic), e.map { $0["topic"]!.string! }, "case \(n) \(focus)")
                XCTAssertEqual(plan.map(\.reason), e.map { $0["reason"]!.string! }, "case \(n) \(focus)")
                XCTAssertEqual(plan.map(\.approach), e.map { $0["approach"]!.string! }, "case \(n) \(focus)")
            }
            XCTAssertEqual(pack.topics.map { scenarioFor(subject, $0)?.id }, c["cases"]!.array!.map(\.string), "case \(n)")
            let p = learningProfile(s, now), e = c["profile"]!
            XCTAssertEqual(p.checks, Int(e["checks"]!.number!))
            XCTAssertEqual(p.days, Int(e["days"]!.number!))
            XCTAssertEqual(p.weeks.map(\.checks), e["weeks"]!.array!.map { Int($0["checks"]!.number!) })
            XCTAssertEqual(p.first.correct, Int(e["first"]!["correct"]!.number!))
            XCTAssertEqual(p.delayed.total, Int(e["delayed"]!["total"]!.number!))
            XCTAssertEqual(p.confidentMisses, Int(e["confidentMisses"]!.number!))
            XCTAssertEqual(p.reflection?.days, e["reflection"]?["days"].flatMap { $0.number.map(Int.init) })
            XCTAssertEqual(p.cases, Int(e["cases"]!.number!))
            XCTAssertEqual(p.snapshots, Int(e["snapshots"]!.number!))
        }
    }

    func testHabits() {
        for (n, c) in cases.enumerated() {
            let (subject, bank, pack, now) = course(c)
            let s = study(c["resolved"]), e = c["habits"]!
            let nodes = buildMap(bank, pack, includeCastle: subject != personalSubject)
            let status = statusOf(nodes, s, now)
            let units = pack.topics.map(\.unit).uniqued()
            let quick = quickRound(nodes, status, bank, s, now, tape(c["nextRound"]!["numbers"]))
            XCTAssertEqual(quick?.topic.topic, e["quick"]?["topic"]?.string, "case \(n)")
            XCTAssertEqual(quick?.mode.rawValue, e["quick"]?["mode"]?.string, "case \(n)")
            XCTAssertEqual(quick?.cards.map(\.id), e["quick"]?["cards"]?.array?.map { $0.string! }, "case \(n)")
            XCTAssertEqual(quick?.question?.id, e["quick"]?["question"]?.string, "case \(n)")
            var reflected = s
            reflected.signals = parseSignals(e["reflected"]!)!
            for (history, key) in [(s, "stops"), (reflected, "reflectedStops")] {
                for (unit, stop) in zip(units, e[key]!.array!) {
                    let mine = caseStop(subject, nodes, status, history, unit)
                    XCTAssertEqual(mine?.topic.topic, stop["topic"]?.string, "case \(n) \(unit)")
                    XCTAssertEqual(mine?.item.id, stop["item"]?.string, "case \(n) \(unit)")
                    XCTAssertEqual(mine?.done, stop["done"]?.bool, "case \(n) \(unit)")
                }
            }
            check(studyDays(s, now), e["days"]!, "case \(n)")
            XCTAssertEqual(stillOpen(s, bank.questions.map(\.id)), Int(e["open"]!.number!), "case \(n)")
            XCTAssertEqual(answeredToday(s, now), e["answered"]!.bool, "case \(n)")
            let fixes = fixRounds(pack, bank, s, now)
            for (unit, ids) in zip(units, e["fixes"]!.array!) {
                XCTAssertEqual((fixes[unit] ?? []).map { $0.question!.id }, ids.array!.map { $0.string! }, "case \(n) \(unit)")
            }
        }
    }

    /// Skip and gold tests: the path, what is offered, and everything that must leave a skipped lesson alone.
    func testUnitTests() throws {
        let rows = Self.fixture["unitTests"]!.array!
        XCTAssertEqual(rows.count, 60)
        for (n, c) in rows.enumerated() {
            let (subject, bank, pack, now) = course(c)
            let s = study(c["study"])
            let nodes = buildMap(bank, pack, includeCastle: subject != personalSubject)
            let status = statusOf(nodes, s, now)
            let expected = c["status"]!.array!
            XCTAssertEqual(nodes.map(\.id), expected.map { $0["id"]!.string! }, "case \(n)")
            for e in expected {
                let id = e["id"]!.string!, st = status[id]!
                let at = "case \(n) \(id)"
                XCTAssertEqual(st.passed, e["passed"]!.bool!, at)
                XCTAssertEqual(st.stars, Int(e["stars"]!.number!), at)
                XCTAssertEqual(st.unlocked, e["unlocked"]!.bool!, at)
                XCTAssertEqual(st.current, e["current"]!.bool!, at)
                XCTAssertEqual(st.skipped, e["skipped"]!.bool!, at)
                XCTAssertEqual(st.gold?.rawValue, e["gold"]!.string, at)
                XCTAssertEqual(st.progress?.state.rawValue, e["state"]!.string, at)
            }
            let units = pack.topics.map(\.unit).uniqued()
            XCTAssertEqual(units.map { skipTest(nodes, status, s, $0, now)?.id }, c["skips"]!.array!.map(\.string), "case \(n)")
            let graph = buildGraph(subject, pack, bank, s, now)
            XCTAssertEqual(graph.nodes.map { graph.foundation($0.lesson)?.lesson.topic }, c["foundations"]!.array!.map(\.string), "case \(n)")
            for focus in Focus.allCases {
                XCTAssertEqual(planFor(subject, pack, bank, s, now, focus).map(\.topic.topic),
                               c["plans"]![focus.rawValue]!.array!.map { $0.string! }, "case \(n) \(focus)")
            }
            let quick = quickRound(nodes, status, bank, s, now, { 0 })
            XCTAssertEqual(quick?.topic.topic, c["quick"]?["topic"]?.string, "case \(n)")
            XCTAssertEqual(quick?.cards.map(\.id), c["quick"]?["cards"]?.array?.map { $0.string! }, "case \(n)")
            let fixes = fixRounds(pack, bank, s, now)
            XCTAssertEqual(units.map { (fixes[$0] ?? []).map { $0.question!.id } },
                           c["fixes"]!.array!.map { $0.array!.map { $0.string! } }, "case \(n)")
        }
    }

    private func check(_ days: StudyDays, _ d: JSONValue, _ at: String) {
        XCTAssertEqual(days.days, Int(d["days"]!.number!), at)
        XCTAssertEqual(days.rests, Int(d["rests"]!.number!), at)
        XCTAssertEqual(days.earnBack?.days, d["earnBack"]?["days"].flatMap { $0.number.map { Int($0) } }, at)
        XCTAssertEqual(days.earnBack?.left, d["earnBack"]?["left"].flatMap { $0.number.map { Int($0) } }, at)
    }

    /// Whole days back from now, so the counts hold in any time zone without a clock change.
    func testStudyDays() {
        let now = millis(Self.fixture["now"])!
        for (n, run) in Self.fixture["runs"]!.array!.enumerated() {
            var s = Study.empty
            s.results = run["answers"]!.array!.map {
                CheckResult(eventId: nil, topic: "t", questionId: "q", right: true, sure: true, at: Int($0.number!))
            }
            check(studyDays(s, now), run["expected"]!, "run \(n)")
        }
    }

    func testMerge() {
        for (n, c) in cases.enumerated() {
            let a = study(c["valid"]), b = study(c["other"])
            XCTAssertEqual(mergeStudy(a, b), study(c["merged"]), "case \(n)")
            XCTAssertEqual(mergeStudy(b, a), study(c["mergedBack"]), "case \(n)")
            XCTAssertEqual(mergeStudy(mergeStudy(a, b), b), mergeStudy(a, b), "case \(n) idempotent")
        }
    }

    func testProgressFileKeepsEverything() throws {
        for c in cases {
            let s = study(c["valid"])
            let data = progressFile(s, 1_766_300_000_000, subject: "statistics")
            XCTAssertEqual(readProgressFile(data, subject: "statistics"), s)
            XCTAssertNil(readProgressFile(data))
        }
    }
}
