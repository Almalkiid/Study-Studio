/** Original two-decision exercises. Each first choice opens a different situation. */
export interface Probe {
    prompt: string;
    choices: string[];
    answer: number;
    why: string;
}
export interface Scenario {
    id: string;
    title: string;
    opening: Probe;
    repair: Probe;
    stretch: Probe;
    distinction: string;
}

function ask(prompt: string, a: string, b: string, answer: 0 | 1, why: string): Probe {
    return { prompt, choices: [a, b], answer, why };
}

export const scenarios: Scenario[] = [
    {
        id: "statistics-1-1", title: "Run the help desk", distinction: "middle observation with equal share",
        opening: ask("Five calls took 2, 3, 4, 6 and 35 minutes. Report the duration of the middle call when ranked.",
            "10 min", "4 min", 1, "Four is third in order. Ten spreads all 50 minutes equally across the calls."),
        repair: ask("You posted 10 minutes. A supervisor removes the 35-minute call for review. What is the new median?",
            "3.5 min", "4 min", 0, "Four calls remain. Average the two middle times, 3 and 4."),
        stretch: ask("The 35-minute call actually took 55 minutes. How much more staff time per call should you budget on average?",
            "No change", "4 min", 1, "The total rises by 20 minutes across five calls. The median stays at four."),
    },
    {
        id: "statistics-1-2", title: "Calibrate the cold room", distinction: "moving the scale with widening the spread",
        opening: ask("A sensor reads −3, 2 and 5 °C. You add 2 °C to every reading. Report the corrected range.",
            "8 °C", "10 °C", 0, "The corrected endpoints are −1 and 7. Both moved equally."),
        repair: ask("The report is flagged. A spare sensor shows −2 °C to 6 °C. How far apart are its endpoints?",
            "4 °C", "8 °C", 1, "From −2 to zero is two degrees, then six more to reach 6."),
        stretch: ask("With corrected readings from −1 to 7 °C, which new reading forces a wider range?",
            "−2 °C", "6 °C", 0, "A new minimum of −2 makes the span nine degrees. Six lies inside the old span."),
    },
    {
        id: "statistics-1-3", title: "Inspect two production lines", distinction: "raw count with share of a group",
        opening: ask("Line A has 4 faulty units out of 20. Line B has 8 out of 80. Investigate the higher defect rate.",
            "Line B", "Line A", 1, "A loses one in five units. B loses one in ten."),
        repair: ask("You visit B. On that line alone, which fraction gives the defect rate?",
            "8 / 80", "8 / 100", 0, "Only the 80 units on B belong in B’s denominator."),
        stretch: ask("Your manager asks for the combined defect rate. What goes on the report?",
            "15%", "12%", 1, "Twelve of the hundred units failed. Averaging the two rates equally gives the smaller line too much weight."),
    },
    {
        id: "statistics-2-1", title: "Plan a backup bus", distinction: "at least one with exactly one",
        opening: ask("The chance of zero breakdowns today is 83%. What is the chance the backup bus is needed for at least one breakdown?",
            "17%", "83%", 0, "The backup is needed whenever zero breakdowns fails to hold. Subtract 83% from 100%."),
        repair: ask("Dispatch records either zero, one or several breakdowns. Which outcomes require a backup?",
            "Exactly one", "One or several", 1, "Several still includes at least one breakdown."),
        stretch: ask("Exactly one breakdown has probability 12%. How likely are two or more?",
            "5%", "17%", 0, "Split the 17% chance into exactly one and two or more. The remainder is 5%."),
    },
    {
        id: "statistics-2-2", title: "Operate a raffle", distinction: "replacement with removal on the second draw",
        opening: ask("Two of five tickets win a prize. After a random draw, return the ticket and mix well. How likely are two wins in two draws?",
            "4 in 25", "1 in 10", 0, "Each draw has a 2/5 chance of winning. Replacement keeps that chance constant, so multiply 2/5 by 2/5."),
        repair: ask("A winner puts their ticket back. After mixing, how many of the five tickets can win again?",
            "One", "Two", 1, "Both winning tickets are back in the box."),
        stretch: ask("The rules change. Keep the first winning ticket out. Given that first win, what is the chance of a second win?",
            "2 in 5", "1 in 4", 1, "One winner remains among four tickets. This is the chance conditional on the first win."),
    },
    {
        id: "statistics-2-3", title: "Survey a night shift", distinction: "larger samples with better coverage",
        opening: ask("You need commuting data for all staff. Your first 30 replies came from day workers. Which redesign gives night workers a chance to respond?",
            "Collect 3,000 day replies", "Draw randomly from the full roster", 1, "More daytime replies still leave out every night worker."),
        repair: ask("Your 3,000 day replies are in. Can you estimate night workers’ habits directly from them?",
            "Yes, the sample is large", "No, none worked nights", 1, "The missing group is still missing. Include both shifts in the sampling frame."),
        stretch: ask("Everyone is invited, but only cyclists reply. Can you safely generalize the cycling rate?",
            "No, response may depend on commuting mode", "Yes, everyone was invited", 0, "The invitations covered everyone. Selective response can still bias the estimate."),
    },
    {
        id: "physics-1-1", title: "Recover a delivery robot", distinction: "route length with change in position",
        opening: ask("A robot rolls 12 m east and 5 m west. Where should the recovery team look relative to the start?",
            "17 m east", "7 m east", 1, "The return cancels five metres of eastward displacement. Total travel was 17 m."),
        repair: ask("The team is too far east. A beacon shows the robot fully retracing the route to its start. What is its displacement from the start now?",
            "0 m", "34 m east", 0, "The end and start coincide. The path can be long while displacement is zero."),
        stretch: ask("You retrieve the robot 7 m east and it rolls directly back to the start. What distance does its odometer add over the whole trip?",
            "24 m", "0 m", 0, "The odometer adds all three legs, 12 + 5 + 7."),
    },
    {
        id: "physics-1-2", title: "Time a pool trial", distinction: "average velocity with average speed",
        opening: ask("A swimmer covers 25 m out and 25 m back in 40 s. Report average velocity for the full trial.",
            "0 m/s", "1.25 m/s", 0, "Displacement is zero. Speed uses the full 50 m, giving 1.25 m/s."),
        repair: ask("The coach wants the numerator for average velocity. Which reading do you use?",
            "Total distance swum", "Final position minus starting position", 1, "Velocity includes direction, so use the net change in position."),
        stretch: ask("The next trial ends 10 m from the start after swimming 40 m in 32 s. Report the average speed.",
            "0.3125 m/s", "1.25 m/s", 1, "Speed uses total distance divided by total time, or 40/32."),
    },
    {
        id: "physics-1-3", title: "Read a lift sensor", distinction: "velocity direction with acceleration direction",
        opening: ask("Take upward as positive. A descending lift changes velocity from −6 to −2 m/s in 2 s. Its average acceleration is…",
            "−2 m/s²", "+2 m/s²", 1, "The velocity change is −2 − (−6) = +4 m/s over two seconds."),
        repair: ask("The lift continues from −2 m/s to rest. What sign does this change in velocity have?",
            "Positive", "Negative", 0, "Zero minus negative two is positive. A descending lift can accelerate upward."),
        stretch: ask("The lift now accelerates constantly at +2 m/s² from −2 m/s. After another 2 seconds, which way is it moving?",
            "Down", "Up", 1, "Its velocity reaches zero after one second, then rises to +2 m/s."),
    },
    {
        id: "physics-2-1", title: "Pilot a cargo tug", distinction: "maintaining motion with changing motion",
        opening: ask("A tug moves east. Thrust is 500 N east, drag 500 N west. These are its only horizontal forces. What happens while they stay balanced?",
            "It keeps its velocity", "It stops", 0, "Zero net force means zero acceleration. The initial motion continues."),
        repair: ask("The tug is still moving east at 3 m/s. If acceleration stays zero for 2 s, how much does its velocity change?",
            "3 m/s", "0 m/s", 1, "Change equals acceleration times time. With zero acceleration, velocity stays 3 m/s east."),
        stretch: ask("Thrust falls to 300 N and drag stays at 500 N. Find the net horizontal force immediately.",
            "200 N west", "800 N west", 0, "The forces oppose each other. The westward pull exceeds thrust by 200 N."),
    },
    {
        id: "physics-2-2", title: "Load a warehouse cart", distinction: "net force with force per unit mass",
        opening: ask("A motor supplies 60 N of net force. A cart and its load have a total mass of 30 kg. Set the acceleration gauge.",
            "0.5 m/s²", "2 m/s²", 1, "Divide the 60 N net force by 30 kg of mass."),
        repair: ask("You unload the cart to 15 kg and keep net force fixed. Compared with the loaded cart, acceleration…",
            "Halves", "Doubles", 1, "The same force acts on half as much mass, raising the acceleration from 2 to 4 m/s²."),
        stretch: ask("You load another 15 kg. To keep the same acceleration, how much net force must the motor supply?",
            "90 N", "60 N", 0, "Multiply the new total of 45 kg by 2 m/s²."),
    },
    {
        id: "physics-2-3", title: "Test a docking mechanism", distinction: "paired forces on different objects with equal accelerations",
        opening: ask("A 100 kg probe pushes a 400 kg satellite with 20 N. How hard does the satellite push back?",
            "20 N", "80 N", 0, "The two bodies exert equal and opposite contact forces on each other."),
        repair: ask("Which object feels the reaction to the probe’s push on the satellite?",
            "The satellite", "The probe", 1, "The satellite feels the probe’s push. The probe feels the satellite’s push."),
        stretch: ask("Assume only the docking forces act. Which object has the larger acceleration magnitude?",
            "The probe", "Neither, they are equal", 0, "Both experience 20 N. Dividing by mass gives 0.2 m/s² for the probe and 0.05 m/s² for the satellite."),
    },
    {
        id: "audit-sample", title: "Investigate supplier payments", distinction: "sampling bias with sampling variability",
        opening: ask("Estimate late payment frequency across all suppliers. A team sampled 30 payments only from preferred suppliers. Which redesign addresses coverage?",
            "Expand to 3,000 preferred payments", "Sample randomly from all payments", 1, "Increasing the count can improve precision within the preferred group. The excluded payments still have no chance of selection."),
        repair: ask("Among the 3,000 preferred payments, 1% are late. Other suppliers make up half of all payments. Can you conclude that 1% of all payments are late?",
            "No, half the population was excluded", "Yes, 3,000 is sufficient", 0, "The untested group could have a very different rate. Rebuild the list of eligible payments before choosing a sample size."),
        stretch: ask("You sample from the full list. Payment dates are missing only for disputed items. What should happen before reporting a rate?",
            "Count missing dates as timely", "Investigate the missing dates", 1, "Disputed payments could be more likely to be late. Trace the missing evidence and state any unresolved limitation."),
    },
    {
        id: "audit-controls", title: "Test payment approvals", distinction: "control design with evidence of operation",
        opening: ask("Policy requires two different approvers before release. To test operation last quarter, which evidence would you inspect first?",
            "Release records with approver IDs and times", "The latest policy wording", 0, "The policy describes the requirement. Transaction records let you compare actual approvals against the release time."),
        repair: ask("The policy does require two approvers. Does that establish that the sampled payment complied?",
            "Yes, the policy is signed", "No, trace the individual payment", 1, "A rule alone cannot establish whether staff followed it on a particular payment."),
        stretch: ask("One payment shows approval by A at 09:15 and B at 09:30. Release was 09:20 on the same clock. What do you flag?",
            "Second approval came after release", "No issue because both signed", 0, "The second signature missed the preventive deadline. Verify the records before assessing the cause or impact."),
    },
];
